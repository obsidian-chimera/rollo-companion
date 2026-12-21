package com.xerorollover.rollo;

import android.accounts.Account;
import android.accounts.AccountManager;
import android.app.Activity;
import android.content.Intent;
import android.content.SharedPreferences;
import android.webkit.WebView;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.Scope;
import java.io.*;
import java.net.*;
import java.util.*;
import javax.net.ssl.HttpsURLConnection;
import org.json.*;

final class GoogleBridge {
    private final Activity host;
    private final WebView web;
    private final SharedPreferences accounts;
    private static final int PICK=501, CONSENT=502;
    private static final String IDENTITY="https://openidconnect.googleapis.com/v1/userinfo";
    private static final List<Scope> SCOPES=Arrays.asList(
        new Scope("openid"), new Scope("https://www.googleapis.com/auth/userinfo.email"),
        new Scope("https://www.googleapis.com/auth/calendar.readonly"),
        new Scope("https://www.googleapis.com/auth/tasks.readonly"));
    private int seq;
    private String target, id, email;
    GoogleBridge(Activity host,WebView web){
        this.host=host; this.web=web;
        accounts=host.getSharedPreferences("google.accounts",Activity.MODE_PRIVATE);
    }
    private void send(int key,Object data){
        if(!host.isDestroyed())web.evaluateJavascript("window.rolloGoogleReply("+key+","+JSONObject.quote(data.toString())+")",null);
    }
    private void finish(Object data){
        int k=seq;seq=0;target=null;id=null;email=null;send(k,data);
    }
    private void fail(String msg){finish("{\"error\":"+JSONObject.quote(msg)+"}");}
    private JSONObject identity(String sub,String name)throws JSONException{
        return new JSONObject().put("id",sub).put("email",name);
    }
    void call(int key,String message){
        if(seq!=0){send(key,"{\"error\":\"Google is busy. Finish the current request.\"}");return;}
        seq=key;
        try{
            JSONObject cmd=new JSONObject(message);
            id=cmd.optString("id","");
            switch(cmd.getString("op")){
            case "list":
                JSONArray list=new JSONArray();
                for(String sub:accounts.getAll().keySet())list.put(identity(sub,accounts.getString(sub,"")));
                finish(list);return;
            case "remove":
                accounts.edit().remove(id).apply();finish("true");return;
            case "add":
                id="";
                host.startActivityForResult(AccountManager.newChooseAccountIntent(null,null,new String[]{"com.google"},null,null,null,null),PICK);
                return;
            case "page":
                target=cmd.getString("url");
                if(!allowed(target)){fail("Unsupported request.");return;}
                String name=accounts.getString(id,null);
                if(name==null){fail("Please reconnect your account.");return;}
                authorize(name);return;
            default:fail("Unknown action.");
            }
        }catch(Exception ex){fail("Cannot start Google sign-in. Check Google Play services.");}
    }
    private boolean allowed(String s)throws Exception{
        URI uri=new URI(s);
        if(!"https".equals(uri.getScheme())||uri.getRawFragment()!=null||s.length()>17000)return false;
        String path=uri.getPath();
        if(path.contains("/../")||path.contains("/./"))return false;
        return ("www.googleapis.com".equals(uri.getRawAuthority())&&path.matches("/calendar/v3/(users/me/calendarList|calendars/[^/]+/events)"))
            || ("tasks.googleapis.com".equals(uri.getRawAuthority())&&path.matches("/tasks/v1/(users/@me/lists|lists/[^/]+/tasks)"));
    }
    private void authorize(String name){
        email=name;
        AuthorizationRequest request=AuthorizationRequest.builder()
            .setAccount(new Account(name,"com.google")).setRequestedScopes(SCOPES).build();
        Identity.getAuthorizationClient(host).authorize(request)
            .addOnSuccessListener(this::authorised)
            .addOnFailureListener(e->fail("Google authorisation failed. Check your test user access, Android package and signing fingerprint."));
    }
    boolean result(int req,int res,Intent data){
        if(req!=PICK&&req!=CONSENT)return false;
        if(seq==0)return true;
        if(res!=Activity.RESULT_OK||data==null){fail("Sign-in cancelled.");return true;}
        try{
            if(req==PICK){
                String name=data.getStringExtra(AccountManager.KEY_ACCOUNT_NAME);
                if(name==null)throw new IllegalArgumentException();
                authorize(name);
            }else authorised(Identity.getAuthorizationClient(host).getAuthorizationResultFromIntent(data));
        }catch(Exception ex){fail("Google could not confirm authorisation. Please reconnect.");}
        return true;
    }
    private void authorised(AuthorizationResult r){
        if(r.hasResolution()){
            try{host.startIntentSenderForResult(r.getPendingIntent().getIntentSender(),CONSENT,null,0,0,0);}
            catch(Exception e){fail("Could not open Google consent.");}
            return;
        }
        String token=r.getAccessToken();
        if(token==null||token.isEmpty()){fail("Google access was not granted.");return;}
        final String url=target, selected=email;
        new Thread(()->{
            try{
                if(url!=null){
                    JSONObject page=get(url,token);
                    host.runOnUiThread(()->finish(page));
                }else{
                    JSONObject info=get(IDENTITY,token);
                    String sub=info.getString("sub"),mail=info.getString("email");
                    if(!mail.equalsIgnoreCase(selected)||!sub.matches("[A-Za-z0-9_-]{1,255}")){
                        host.runOnUiThread(()->fail("Google returned a different account. Select the account again."));return;
                    }
                    JSONObject user=identity(sub,mail);
                    host.runOnUiThread(()->{accounts.edit().putString(sub,mail).apply();finish(user);});
                }
            }catch(Status ex){host.runOnUiThread(()->fail("Google HTTP "+ex.code));}
            catch(Exception e){host.runOnUiThread(()->fail("Cannot read Google data. Check your network and permissions."));}
        }).start();
    }
    static final class Status extends IOException{final int code;Status(int c){code=c;}}
    private JSONObject get(String target,String token)throws Exception{
        HttpsURLConnection c=(HttpsURLConnection)new URL(target).openConnection();
        try{
            c.setInstanceFollowRedirects(false);c.setConnectTimeout(15000);c.setReadTimeout(22000);
            c.setUseCaches(false);c.setRequestProperty("Authorization","Bearer "+token);
            int status=c.getResponseCode();if(status!=200)throw new Status(status);
            try(InputStream in=c.getInputStream()){
                ByteArrayOutputStream buf=new ByteArrayOutputStream();byte[] b=new byte[8192];int n;
                while((n=in.read(b))!=-1){
                    if(buf.size()+n>3*1024*1024)throw new IOException();
                    buf.write(b,0,n);
                }
                return new JSONObject(buf.toString("UTF-8"));
            }
        }finally{c.disconnect();}
    }
}
