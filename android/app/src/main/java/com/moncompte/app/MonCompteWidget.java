package com.moncompte.app;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.widget.RemoteViews;
import android.app.PendingIntent;
import android.content.Intent;

public class MonCompteWidget extends AppWidgetProvider {

    static final String PREFS = "MonCarnetCompteWidget";

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) {
        for (int id : ids) updateWidget(ctx, mgr, id);
    }

    static void updateWidget(Context ctx, AppWidgetManager mgr, int widgetId) {
        SharedPreferences p = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String month        = p.getString("month", "—");
        String balance      = p.getString("balance", "+0 €");
        String prevBalance  = p.getString("prevBalance", "—");
        String prevBalanceN = p.getString("prevBalanceN", "—");
        String income       = p.getString("income", "0 €");
        String expenses     = p.getString("expenses", "0 €");
        String neutralLabel = p.getString("neutralLabel", "");
        boolean negative    = p.getBoolean("negative", false);
        boolean prevNeg     = p.getBoolean("prevNegative", false);
        boolean prevNegN    = p.getBoolean("prevNegativeN", false);

        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.widget_moncompte);

        views.setTextViewText(R.id.widget_month,           month);
        views.setTextViewText(R.id.widget_balance,         balance);
        views.setTextViewText(R.id.widget_prev_balance,    prevBalance);
        views.setTextViewText(R.id.widget_prev_balance_n,  prevBalanceN);
        views.setTextViewText(R.id.widget_income,          income);
        views.setTextViewText(R.id.widget_expenses,        expenses);
        views.setTextViewText(R.id.widget_neutral_label,   neutralLabel);
        views.setViewVisibility(R.id.widget_neutral_row,
                neutralLabel.isEmpty() ? android.view.View.GONE : android.view.View.VISIBLE);

        // Couleur solde réel : vert si positif, rouge si négatif
        int balColor = negative ? Color.parseColor("#FCA5A5") : Color.parseColor("#4ADE80");
        views.setTextColor(R.id.widget_balance, balColor);

        // Couleur prévision sans neutres : bleu clair si positif, rouge si négatif
        int prevColor = prevNeg ? Color.parseColor("#FCA5A5") : Color.parseColor("#93C5FD");
        views.setTextColor(R.id.widget_prev_balance, prevColor);

        // Couleur prévision avec neutres : violet si positif, rouge si négatif
        int prevNColor = prevNegN ? Color.parseColor("#FCA5A5") : Color.parseColor("#C4B5FD");
        views.setTextColor(R.id.widget_prev_balance_n, prevNColor);

        // Tap sur n'importe quelle zone → ouvre l'app
        Intent intent = new Intent(ctx, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(ctx, 0, intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_balance_block,   pi);
        views.setOnClickPendingIntent(R.id.widget_prev_block,      pi);
        views.setOnClickPendingIntent(R.id.widget_prev_block_n,    pi);
        views.setOnClickPendingIntent(R.id.widget_income_block,    pi);
        views.setOnClickPendingIntent(R.id.widget_expenses_block,  pi);

        mgr.updateAppWidget(widgetId, views);
    }
}
