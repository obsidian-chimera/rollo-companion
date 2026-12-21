package com.xerorollover.rollo;

import android.content.*;
import android.content.pm.PackageInstaller;
import android.widget.Toast;

public final class InstallStatus extends BroadcastReceiver {
    @Override public void onReceive(Context context,Intent event){
        int status=event.getIntExtra(PackageInstaller.EXTRA_STATUS,PackageInstaller.STATUS_FAILURE);
        if(status==PackageInstaller.STATUS_SUCCESS)return;
        if(status==PackageInstaller.STATUS_PENDING_USER_ACTION){
            Intent confirm=event.getParcelableExtra(Intent.EXTRA_INTENT);
            if(confirm!=null){
                try{context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));return;}
                catch(ActivityNotFoundException|SecurityException ignored){}
            }
        }
        Toast.makeText(context,"Rollo update paused. Open Updates to retry.",Toast.LENGTH_LONG).show();
    }
}
