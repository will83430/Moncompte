# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# ── MonCompte : règles R8 (release minifiée) ──
# Scanner QR (OutSystems) : annotations Gson présentes seulement à la compilation
-dontwarn com.google.gson.annotations.SerializedName
# Ses paramètres sont (dé)sérialisés par réflexion : garder les noms de champs
-keep class com.outsystems.plugins.barcode.** { *; }
