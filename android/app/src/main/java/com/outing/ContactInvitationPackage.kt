package com.outing

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.provider.ContactsContract.CommonDataKinds.Phone
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager

class ContactInvitationPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(ContactInvitation(context))
    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}

private class ContactInvitation(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    private val requestCode = 17284
    private var pending: Promise? = null
    private var invitation = ""
    private val listener = object : BaseActivityEventListener() {
        override fun onActivityResult(activity: Activity, request: Int, result: Int, data: Intent?) {
            if (request != requestCode) return
            val promise = pending ?: return
            pending = null
            val body = invitation
            invitation = ""
            val uri = data?.data
            if (result != Activity.RESULT_OK || uri == null) {
                promise.resolve(false)
                return
            }
            try {
                require(uri.scheme == "content")
                val number = activity.contentResolver.query(uri, arrayOf(Phone.NUMBER), null, null, null)?.use {
                    if (it.moveToFirst()) it.getString(0) else null
                }
                require(!number.isNullOrBlank())
                activity.startActivity(Intent(Intent.ACTION_SENDTO, Uri.fromParts("smsto", number, null)).putExtra("sms_body", body))
                promise.resolve(true)
            } catch (error: Exception) {
                promise.reject("INVITE_COMPOSER", "Could not open a text message for this contact.", error)
            }
        }
    }
    init { context.addActivityEventListener(listener) }
    override fun getName() = "OutingContactInvitation"

    @ReactMethod
    fun open(message: String, promise: Promise) {
        val activity = context.currentActivity
        if (activity == null) { promise.reject("INVITE_ACTIVITY", "Open Outing to invite a contact."); return }
        activity.runOnUiThread {
            if (pending != null) { promise.reject("INVITE_BUSY", "The contact picker is already open."); return@runOnUiThread }
            pending = promise
            invitation = message
            try {
                activity.startActivityForResult(Intent(Intent.ACTION_PICK, Phone.CONTENT_URI), requestCode)
            } catch (error: Exception) {
                pending = null
                invitation = ""
                promise.reject("INVITE_PICKER", "No contact picker is available on this device.", error)
            }
        }
    }
    override fun invalidate() {
        context.removeActivityEventListener(listener)
        pending?.resolve(false)
        pending = null
        invitation = ""
        super.invalidate()
    }
}
