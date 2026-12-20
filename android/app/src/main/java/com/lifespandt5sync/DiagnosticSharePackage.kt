package com.lifespandt5sync

import android.content.ClipData
import android.content.Intent
import androidx.core.content.FileProvider
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager
import java.io.File

class DiagnosticShareModule(
    private val reactContext: ReactApplicationContext,
) : ReactContextBaseJavaModule(reactContext) {

    override fun getName(): String = "DiagnosticShare"

    @ReactMethod
    fun shareTextFile(fileName: String, content: String, promise: Promise) {
        try {
            val directory = File(reactContext.cacheDir, "diagnostic-logs")
            if (!directory.exists() && !directory.mkdirs()) {
                throw IllegalStateException("Could not create diagnostic log directory.")
            }

            val file = File(directory, fileName)
            file.writeText(content, Charsets.UTF_8)

            val authority = "${reactContext.packageName}.fileprovider"
            val uri = FileProvider.getUriForFile(reactContext, authority, file)
            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_STREAM, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                clipData = ClipData.newUri(
                    reactContext.contentResolver,
                    file.name,
                    uri,
                )
            }
            val chooser = Intent.createChooser(sendIntent, "Share DT5 diagnostic log").apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            reactContext.startActivity(chooser)
            promise.resolve(file.absolutePath)
        } catch (error: Exception) {
            promise.reject("DIAGNOSTIC_SHARE_FAILED", error.message, error)
        }
    }
}

class DiagnosticSharePackage : ReactPackage {
    override fun createNativeModules(
        reactContext: ReactApplicationContext,
    ): List<NativeModule> = listOf(DiagnosticShareModule(reactContext))

    override fun createViewManagers(
        reactContext: ReactApplicationContext,
    ): List<ViewManager<*, *>> = emptyList()
}
