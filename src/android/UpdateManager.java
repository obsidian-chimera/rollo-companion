package com.xerorollover.rollo;

import android.app.*;
import android.content.*;
import android.content.pm.*;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.webkit.WebView;
import org.json.*;
import java.io.*;
import java.net.URL;
import java.nio.file.*;
import java.security.MessageDigest;
import java.security.cert.CertificateFactory;
import java.util.*;
import java.util.concurrent.Executors;
import javax.net.ssl.HttpsURLConnection;

final class UpdateManager {
    private static final String ROOT="https://api.github.com/repos/obsidian-chimera/rollo-companion/";
    private static final String APK="Rollo-Android.apk";
    private static final int LIMIT=64*1024*1024;
    private static final java.util.concurrent.ExecutorService queue=Executors.newSingleThreadExecutor();
    private final Activity host;
    private final WebView web;
    private final SessionVault vault;
    private final File cache;
    private final PackageManager pm;
    private final android.content.pm.Signature signer;
    private static class Failure extends IOException {Failure(String msg){super(msg);}}
    private static void check(boolean ok)throws Failure{
        if(!ok)throw new Failure("Update verification failed. Keeping your installed app.");
    }
    UpdateManager(Activity host,WebView web){
        this.host=host;this.web=web;
        vault=new SessionVault(host,"rollo.github.v1");
        pm=host.getPackageManager();
        cache=new File(host.getCacheDir(),"updates");
        try{signer=pm.getPackageInfo(host.getPackageName(),PackageManager.GET_SIGNING_CERTIFICATES).signingInfo.getApkContentsSigners()[0];}
        catch(Exception e){throw new IllegalStateException(e);}
    }
    void request(int seq,String request){
        queue.execute(()->{
            String answer;
            try{
                JSONObject cmd=new JSONObject(request);
                answer=run(cmd.getString("op"),cmd.optString("url","").trim()).toString();
            }catch(Exception e){
                String reason=e instanceof Failure?e.getMessage():"Could not complete the update. Check connectivity, permissions and free space.";
                answer="{\"error\":"+JSONObject.quote(reason)+"}";
            }
            final String result=answer;
            host.runOnUiThread(()->{if(!host.isDestroyed())web.evaluateJavascript("window.rolloGoogleReply("+seq+","+JSONObject.quote(result)+")",null);});
        });
    }
    private byte[] get(String path,String token,int limit)throws Exception{
        URL url=new URL(ROOT+path);
        for(int hop=0;hop<4;hop++){
            HttpsURLConnection c=(HttpsURLConnection)url.openConnection();
            try{
                c.setUseCaches(false);c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(12000);c.setReadTimeout(25000);
                c.setRequestProperty("User-Agent","Rollo-Companion");
                if(hop==0)c.setRequestProperty("Authorization","Bearer "+token);
                c.setRequestProperty("Accept",path.equals("releases/latest")?"application/vnd.github+json":
                    path.startsWith("releases/assets/")?"application/octet-stream":"application/vnd.github.raw+json");
                int status=c.getResponseCode();
                if(status==404)return null;
                if(status==401||status==403)throw new Failure("Check the GitHub token, its expiry and the API rate limit.");
                if(status==302||status==307||status==301){
                    url=new URL(c.getHeaderField("Location"));
                    check(url.getProtocol().equals("https")&&(url.getAuthority().equals("release-assets.githubusercontent.com")||url.getAuthority().equals("objects.githubusercontent.com")));
                    continue;
                }
                if(status!=200)throw new Failure("GitHub returned HTTP "+status+". Try again later.");
                check(c.getContentLengthLong()<=limit);
                try(InputStream stream=c.getInputStream();ByteArrayOutputStream buf=new ByteArrayOutputStream()){
                    byte[] bytes=new byte[32768];int n;
                    while((n=stream.read(bytes))!=-1){check(buf.size()+n<=limit);buf.write(bytes,0,n);}
                    check(buf.size()>0);return buf.toByteArray();
                }
            }finally{c.disconnect();}
        }
        throw new Failure("Unexpected download redirect.");
    }
    private static int compare(String a,String b){
        String[] x=a.split("\\."),y=b.split("\\.");
        for(int i=0;i<3;i++){
            int diff=Integer.parseInt(x[i])-Integer.parseInt(y[i]);if(diff!=0)return diff;
        }
        return 0;
    }
    private final class Release {
        final String version,hash,path;
        final int code;
        final byte[] manifest;
        Release(byte[] raw,String path)throws Exception{
            manifest=raw;this.path=path;
            check(raw.length<=32768);
            JSONObject env=new JSONObject(new String(raw,"UTF-8"));
            byte[] payload=Base64.getDecoder().decode(env.getString("payload"));
            java.security.Signature verifier=java.security.Signature.getInstance("SHA256withRSA");
            verifier.initVerify(CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(signer.toByteArray())));
            verifier.update(payload);
            check(verifier.verify(Base64.getDecoder().decode(env.getString("signature"))));
            JSONObject info=new JSONObject(new String(payload,"UTF-8"));
            version=info.getString("version"); code=info.getInt("androidCode");
            hash=info.getJSONObject("sha256").getString(APK);
            check("rollo-release-1".equals(info.getString("format"))&&host.getPackageName().equals(info.getString("app"))
                &&"stable".equals(info.getString("channel"))&&code>0&&hash.matches("[0-9a-f]{64}")
                &&version.matches("(0|[1-9][0-9]{0,5})(\\.(0|[1-9][0-9]{0,5})){2}"));
        }
        File file(){return new File(cache,hash+".apk");}
        boolean newer(){return code>BuildConfig.VERSION_CODE&&compare(version,BuildConfig.VERSION_NAME)>0;}
        void validate()throws Exception{
            File f=file();check(f.isFile()&&f.length()>0&&f.length()<=LIMIT&&hash.equals(digest(Files.readAllBytes(f.toPath()))));
            PackageInfo info=pm.getPackageArchiveInfo(f.getPath(),PackageManager.GET_SIGNING_CERTIFICATES);
            check(info!=null&&host.getPackageName().equals(info.packageName)&&version.equals(info.versionName)&&code==info.getLongVersionCode()
                &&info.signingInfo!=null&&Arrays.equals(info.signingInfo.getApkContentsSigners(),new android.content.pm.Signature[]{signer}));
        }
    }
    private static String digest(byte[] data)throws Exception{
        StringBuilder hex=new StringBuilder();
        for(byte b:MessageDigest.getInstance("SHA-256").digest(data))hex.append(String.format(Locale.ROOT,"%02x",b&255));
        return hex.toString();
    }
    private Release latest(String token)throws Exception{
        ArrayList<String[]> sources=new ArrayList<>();
        byte[] data=get("releases/latest",token,1024*1024);
        if(data!=null){
            JSONObject meta=new JSONObject(new String(data,"UTF-8"));
            JSONArray assets=meta.getJSONArray("assets");
            String index=null,asset=null;
            for(int i=0;i<assets.length();i++){
                JSONObject a=assets.getJSONObject(i);
                String path="releases/assets/"+a.getLong("id");
                if("stable.json".equals(a.getString("name")))index=path;
                if(APK.equals(a.getString("name")))asset=path;
            }
            if(index!=null&&!meta.optBoolean("prerelease")&&!meta.optBoolean("draft"))sources.add(new String[]{index,asset});
        }
        sources.add(new String[]{"contents/stable.json?ref=updates","contents/"+APK+"?ref=updates"});
        Release best=null;
        for(String[] source:sources){
            byte[] raw=get(source[0],token,32768);if(raw==null)continue;
            Release r=new Release(raw,source[1]);
            if(best==null||(r.code>best.code&&compare(r.version,best.version)>0))best=r;
        }
        if(best==null)throw new Failure("No signed release found. Allow Contents read access to obsidian-chimera/rollo-companion.");
        return best;
    }
    private void save(File f,byte[] contents)throws IOException{
        File temp=File.createTempFile("new-",".tmp",cache);
        try{
            Files.write(temp.toPath(),contents);
            Files.move(temp.toPath(),f.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
        }finally{temp.delete();}
    }
    private JSONObject state(String state,String version)throws Exception{
        return new JSONObject().put("state",state).put("version",version);
    }
    private JSONObject run(String op,String supplied)throws Exception{
        File index=new File(cache,"stable.json");
        if("update-clear".equals(op)){
            check(vault.write(""));index.delete();return state("setup","");
        }
        if("update-install".equals(op)){
            Release r=new Release(Files.readAllBytes(index.toPath()),null);
            check(r.newer());r.validate();
            if(!pm.canRequestPackageInstalls()){
                if("settings".equals(supplied))host.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+host.getPackageName())));
                return state("permission",r.version);
            }
            install(r);return state("installing",r.version);
        }
        check("update-check".equals(op));
        String token=supplied.isEmpty()?vault.read():supplied;
        if(token==null||token.isEmpty())return state("setup","");
        if(!token.matches("github_pat_[A-Za-z0-9_]{20,350}"))throw new Failure("Use a fine-grained GitHub token restricted to this repository.");
        Release r=latest(token);
        if(!supplied.isEmpty())check(vault.write(token));
        if(!r.newer()){
            check(r.code==BuildConfig.VERSION_CODE&&r.version.equals(BuildConfig.VERSION_NAME));
            return state("current",r.version);
        }
        check(r.path!=null);
        if(!r.file().isFile()||r.file().length()>LIMIT||!r.hash.equals(digest(Files.readAllBytes(r.file().toPath())))){
            byte[] apk=get(r.path,token,LIMIT);
            check(apk!=null&&r.hash.equals(digest(apk)));save(r.file(),apk);
        }
        r.validate();save(index,r.manifest);
        return state(pm.canRequestPackageInstalls()?"ready":"permission",r.version);
    }
    private void install(Release r)throws Exception{
        PackageInstaller pi=pm.getPackageInstaller();
        PackageInstaller.SessionParams params=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(host.getPackageName());
        params.setSize(r.file().length());
        if(Build.VERSION.SDK_INT>=31)params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id=pi.createSession(params);
        try(PackageInstaller.Session session=pi.openSession(id)){
            try(InputStream in=new FileInputStream(r.file());OutputStream out=session.openWrite("base.apk",0,r.file().length())){
                byte[] buffer=new byte[32768];int n;
                while((n=in.read(buffer))!=-1)out.write(buffer,0,n);
                session.fsync(out);
            }
            Intent status=new Intent(host,InstallStatus.class).setAction("com.xerorollover.rollo.UPDATE_RESULT");
            int flags=PendingIntent.FLAG_UPDATE_CURRENT|(Build.VERSION.SDK_INT>=31?PendingIntent.FLAG_MUTABLE:0);
            session.commit(PendingIntent.getBroadcast(host,id,status,flags).getIntentSender());
        }catch(Exception e){pi.abandonSession(id);throw e;}
    }
}
