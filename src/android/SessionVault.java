package com.xerorollover.rollo;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

// Separate Keystore aliases and files for GitHub and Supabase.
final class SessionVault {
    private final SharedPreferences prefs;
    private final String KEY;
    SessionVault(Context context) {this(context,"rollo.cloud.session.v1");}
    SessionVault(Context context,String alias) {
        KEY=alias;
        prefs = context.getSharedPreferences(KEY, Context.MODE_PRIVATE);
    }
    private SecretKey key() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(KEY)) return (SecretKey)store.getKey(KEY, null);
        KeyGenerator gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(KEY, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    synchronized boolean write(String value) {
        try {
            if(value == null || value.length()>4096) return false;
            if(value.isEmpty()) return prefs.edit().clear().commit();
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key());
            byte[] encrypted = cipher.doFinal(value.getBytes("UTF-8"));
            return prefs.edit().putString("iv",Base64.encodeToString(cipher.getIV(),Base64.NO_WRAP))
                .putString("data",Base64.encodeToString(encrypted,Base64.NO_WRAP)).commit();
        } catch(Exception e) {return false;}
    }
    synchronized String read() {
        if(!prefs.contains("data"))return "";
        try {
            byte[] iv = Base64.decode(prefs.getString("iv",""),Base64.NO_WRAP);
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE,key(),new GCMParameterSpec(128,iv));
            return new String(cipher.doFinal(Base64.decode(prefs.getString("data",""),Base64.NO_WRAP)),"UTF-8");
        } catch(Exception e) {return null;}
    }
}
