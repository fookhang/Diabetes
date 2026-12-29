import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.file.*;
import java.security.*;
import java.security.cert.CertificateFactory;
import java.util.*;
import java.util.zip.*;
import java.io.ByteArrayInputStream;

/** Independent integrity check of a single-signer RSA/SHA-256 v2 test APK. */
public class VerifyApk {
    static void check(boolean ok) { if (!ok) throw new IllegalStateException("Invalid APK"); }
    static ByteBuffer wrap(byte[] data) {return ByteBuffer.wrap(data).order(ByteOrder.LITTLE_ENDIAN);}
    static ByteBuffer part(ByteBuffer source) {
        int size=source.getInt();
        check(size>=0 && size<=source.remaining());
        byte[] block=new byte[size];
        source.get(block);
        return wrap(block);
    }
    static byte[] prefix(int marker,int length) {
        return ByteBuffer.allocate(5).order(ByteOrder.LITTLE_ENDIAN).put((byte)marker).putInt(length).array();
    }
    public static void main(String[] args) throws Exception {
        Path apk=Path.of(args[0]);
        byte[] bytes=Files.readAllBytes(apk);
        ByteBuffer b=wrap(bytes);
        int end=bytes.length-22;
        check(b.getInt(end)==0x06054b50);
        int directory=b.getInt(end+16);
        check(b.getInt(directory)==0x02014b50 && new String(bytes,directory-16,16,"US-ASCII").equals("APK Sig Block 42"));
        long blockSize=b.getLong(directory-24);
        int start=directory-Math.toIntExact(blockSize)-8;
        b.position(start);
        check(b.getLong()==blockSize);
        check(b.getLong()==blockSize-32 && b.getInt()==0x7109871a);
        ByteBuffer signer=part(part(b));
        check(b.position()==directory-24);
        ByteBuffer data=part(signer), sig=part(part(signer)), pub=part(signer);
        check(!signer.hasRemaining());
        ByteBuffer digest=part(part(data)), cert=part(part(data));
        check(!part(data).hasRemaining() && !data.hasRemaining());
        var x509=CertificateFactory.getInstance("X.509").generateCertificate(new ByteArrayInputStream(cert.array()));
        check(Arrays.equals(x509.getPublicKey().getEncoded(),pub.array()));
        Signature verifier=Signature.getInstance("SHA256withRSA");
        verifier.initVerify(x509.getPublicKey());
        verifier.update(data.array());
        check(sig.getInt()==0x0103 && verifier.verify(part(sig).array()));
        check(digest.getInt()==0x0103);
        List<byte[]> parts=new ArrayList<>();
        b.putInt(end+16,start);
        for(int[] range: new int[][]{{0,start},{directory,end},{end,bytes.length}}) {
            for(int at=range[0];at<range[1];at+=1048576) {
                int n=Math.min(1048576,range[1]-at);
                MessageDigest d=MessageDigest.getInstance("SHA-256");
                d.update(prefix(0xa5,n));d.update(bytes,at,n);parts.add(d.digest());
            }
        }
        MessageDigest all=MessageDigest.getInstance("SHA-256");
        all.update(prefix(0x5a,parts.size()));
        parts.forEach(all::update);
        check(Arrays.equals(part(digest).array(),all.digest()));
        try(ZipFile zip=new ZipFile(apk.toFile())) {
            check(zip.getEntry("resources.arsc").getMethod()==ZipEntry.STORED);
            byte[] dex=zip.getInputStream(zip.getEntry("classes.dex")).readAllBytes();
            check(wrap(dex).getInt(32)==dex.length && wrap(dex).getInt(96)==2);
            Adler32 sum=new Adler32();sum.update(dex,12,dex.length-12);
            check((int)sum.getValue()==wrap(dex).getInt(8));
            MessageDigest sha=MessageDigest.getInstance("SHA-1");sha.update(dex,32,dex.length-32);
            check(Arrays.equals(sha.digest(),Arrays.copyOfRange(dex,12,32)));
            System.out.println("V2 signature, public key, content hashes, DEX checksums OK. Entries: "+zip.size());
        }
    }
}
