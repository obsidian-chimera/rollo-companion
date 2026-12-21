package com.xerorollover.rollo;
import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.*;
import android.widget.*;
import android.graphics.Color;
import org.json.JSONObject;
import java.io.*;
import java.nio.charset.StandardCharsets;
public final class Main extends Activity {
    private static final String URL="https://appassets.androidplatform.net/rollo";
    private WebView web;
    private GoogleBridge google;
    private SessionVault vault;
    private UpdateManager updates;
    private boolean ready;
    private String shared, outgoing;


    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        FrameLayout host=new FrameLayout(this);
        host.setBackgroundColor(Color.rgb(17,17,19));
        host.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());
            return i.consumeSystemWindowInsets();
        });
        web=new WebView(this);
        host.addView(web,new FrameLayout.LayoutParams(-1,-1));setContentView(host);
        web.setBackgroundColor(Color.rgb(17,17,19));
        WebSettings s=web.getSettings();
        s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);s.setAllowContentAccess(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setBlockNetworkLoads(false);
        vault=new SessionVault(this);
        updates=new UpdateManager(this,web);
        web.setWebViewClient(new WebViewClient(){
            @Override public WebResourceResponse shouldInterceptRequest(WebView v,WebResourceRequest req){
                Uri u=req.getUrl();
                if(URL.equals(u.toString()))return null;
                if("https".equals(u.getScheme()) && BuildConfig.CLOUD_HOST.equals(u.getAuthority()) &&
                    (u.getPath().startsWith("/auth/v1/") || u.getPath().equals("/rest/v1/rollo_deadlines"))) return null;
                return new WebResourceResponse("text/plain","UTF-8",new ByteArrayInputStream(new byte[0]));
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v,WebResourceRequest r){return true;}
            @Override public void onPageFinished(WebView v,String url){ready=true;deliver();}
        });
        web.addJavascriptInterface(new Bridge(),"RolloAndroid");
        google = new GoogleBridge(this,web);
        try(InputStream stream=getAssets().open("Rollo.html")){
            BufferedReader r=new BufferedReader(new InputStreamReader(stream,StandardCharsets.UTF_8));
            StringBuilder sb=new StringBuilder();String line;
            while((line=r.readLine())!=null)sb.append(line).append('\n');
            web.loadDataWithBaseURL(URL,sb.toString(),"text/html","UTF-8",URL);
        }catch(IOException e){Toast.makeText(this,"Could not load Rollo",Toast.LENGTH_LONG).show();finish();return;}
        if(state==null)capture(getIntent());
    }
    public final class Bridge{
        @JavascriptInterface public void update(int seq,String request){updates.request(seq,request);}
        @JavascriptInterface public String readSession(){return vault.read();}
        @JavascriptInterface public boolean storeSession(String value){return vault.write(value);}
        @JavascriptInterface public void google(int seq,String message){runOnUiThread(()->google.call(seq,message));}
        @JavascriptInterface public void openTokenSettings(){
            runOnUiThread(()->{
                try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://github.com/settings/personal-access-tokens/new?name=Rollo%20updates&target_name=obsidian-chimera&contents=read")));}
                catch(ActivityNotFoundException e){Toast.makeText(Main.this,"Open GitHub token settings in your browser",Toast.LENGTH_LONG).show();}
            });
        }
        @JavascriptInterface public void openMoodle(){
            runOnUiThread(()->{
                try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://moodle.ucl.ac.uk/my/")).addCategory(Intent.CATEGORY_BROWSABLE));}
                catch(ActivityNotFoundException e){Toast.makeText(Main.this,"Open moodle.ucl.ac.uk in your browser",Toast.LENGTH_LONG).show();}
            });
        }
        @JavascriptInterface public void chooseFile(){
            runOnUiThread(()->{
                try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),10);}
                catch(ActivityNotFoundException e){web.evaluateJavascript("loadImport(null)",null);}
            });
        }
        @JavascriptInterface public void saveFile(String name,String str){
            if(name==null||!name.matches("Rollo-[0-9-]+\\.(ics|json)")||str==null||str.length()>3000000)return;
            runOnUiThread(()->{
                if(outgoing!=null)return;
                outgoing=str;
                try{startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(name.endsWith(".ics")?"text/calendar":"application/json").putExtra(Intent.EXTRA_TITLE,name),11);}
                catch(ActivityNotFoundException e){outgoing=null;web.evaluateJavascript("exportNotice(false)",null);}
            });
        }
    }
    @Override protected void onNewIntent(Intent i){super.onNewIntent(i);capture(i);}
    private void capture(Intent i){
        if(i!=null&&Intent.ACTION_SEND.equals(i.getAction())&&"text/plain".equals(i.getType())){
            String text=i.getStringExtra(Intent.EXTRA_TEXT);
            if(text!=null&&text.length()<=60000){shared=text;deliver();}
        }
    }
    private void deliver(){
        if(!ready||shared==null)return;
        web.evaluateJavascript("receiveShare("+JSONObject.quote(shared)+")",null);shared=null;
    }
    @Override protected void onActivityResult(int req,int res,Intent data){
        super.onActivityResult(req,res,data);
        if(google.result(req,res,data))return;
        Uri uri=(res==RESULT_OK&&data!=null)?data.getData():null;
        if(uri!=null&&!"content".equals(uri.getScheme()))uri=null;
        if(req==10&&uri!=null){
            final Uri input=uri;
            new Thread(()->{
                try(InputStream in=getContentResolver().openInputStream(input)){
                    ByteArrayOutputStream buf=new ByteArrayOutputStream();
                    byte[] chunk=new byte[8192];int n;
                    while((n=in.read(chunk))!=-1){
                        if(n+buf.size()>3000000)throw new IOException();
                        buf.write(chunk,0,n);
                    }
                    String js="loadImport("+JSONObject.quote(buf.toString("UTF-8"))+")";
                    runOnUiThread(()->web.evaluateJavascript(js,null));
                }catch(Exception e){runOnUiThread(()->web.evaluateJavascript("loadImport(null)",null));}
            }).start();
        }
        if(req==11){
            String body=outgoing;outgoing=null;
            if(uri==null)return;
            if(body==null){Toast.makeText(this,"Export interrupted. Please try again.",Toast.LENGTH_LONG).show();return;}
            final Uri out=uri;
            new Thread(()->{
                try(OutputStream stream=getContentResolver().openOutputStream(out,"wt")){
                    if(stream==null)throw new IOException();
                    stream.write(body.getBytes(StandardCharsets.UTF_8));stream.flush();
                }catch(Exception ex){runOnUiThread(()->web.evaluateJavascript("exportNotice(false)",null));return;}
                runOnUiThread(()->web.evaluateJavascript("exportNotice(true)",null));
            }).start();
        }
    }
    @Override public void onBackPressed(){
        web.evaluateJavascript("(function(){if(document.querySelector('dialog').open){document.querySelector('dialog').close();return true}return false})()",v->{if(!"true".equals(v))finish();});
    }
}
