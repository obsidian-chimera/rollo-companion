import java.nio.file.*;
import java.security.*;
import java.util.Base64;
import java.util.Arrays;

// Offline signing, using the same identity as the Android application.
class SignRelease {
 public static void main(String[] args) throws Exception {
  char[] password=Files.readString(Path.of("build/pass")).strip().toCharArray();
  KeyStore keys=KeyStore.getInstance(Path.of("build/sign.jks").toFile(),password);
  if(!Arrays.equals(keys.getCertificate("rollo").getEncoded(),Files.readAllBytes(Path.of("src/windows/release.der"))))
   throw new SecurityException("Windows trust anchor differs from signing certificate");
  byte[] payload=Files.readAllBytes(Path.of("release/update.json"));
  Signature s=Signature.getInstance("SHA256withRSA");
  s.initSign((PrivateKey)keys.getKey("rollo",password));
  Arrays.fill(password,'\0');
  s.update(payload);
  Base64.Encoder enc=Base64.getEncoder();
  Files.writeString(Path.of("release/stable.json"),"{\"payload\":\""+enc.encodeToString(payload)+"\",\"signature\":\""+enc.encodeToString(s.sign())+"\"}\n");
 }
}
