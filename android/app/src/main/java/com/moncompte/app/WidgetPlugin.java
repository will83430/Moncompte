package com.moncompte.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "WidgetPlugin")
public class WidgetPlugin extends Plugin {

    @PluginMethod
    public void updateWidget(PluginCall call) {
        String month            = call.getString("month", "—");
        String balance          = call.getString("balance", "+0 €");
        String prevBalance      = call.getString("prevBalance", "—");
        String prevBalanceN     = call.getString("prevBalanceWithNeutral", "—");
        String income           = call.getString("income", "0 €");
        String expenses         = call.getString("expenses", "0 €");
        String neutralLabel     = call.getString("neutralLabel", "");
        boolean negative        = Boolean.TRUE.equals(call.getBoolean("negative", false));
        boolean prevNeg         = Boolean.TRUE.equals(call.getBoolean("prevNegative", false));
        boolean prevNegN        = Boolean.TRUE.equals(call.getBoolean("prevNegativeWithNeutral", false));

        Context ctx = getContext();
        SharedPreferences.Editor ed = ctx
                .getSharedPreferences(MonCompteWidget.PREFS, Context.MODE_PRIVATE)
                .edit();
        ed.putString("month",              month);
        ed.putString("balance",            balance);
        ed.putString("prevBalance",        prevBalance);
        ed.putString("prevBalanceN",       prevBalanceN);
        ed.putString("income",             income);
        ed.putString("expenses",           expenses);
        ed.putString("neutralLabel",       neutralLabel);
        ed.putBoolean("negative",          negative);
        ed.putBoolean("prevNegative",      prevNeg);
        ed.putBoolean("prevNegativeN",     prevNegN);
        ed.apply();

        // Forcer la mise à jour de tous les widgets
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        int[] ids = mgr.getAppWidgetIds(
                new ComponentName(ctx, MonCompteWidget.class));
        for (int id : ids) MonCompteWidget.updateWidget(ctx, mgr, id);

        call.resolve();
    }
}
