alter table report_private.sales_settings alter column price_krw set default 2900;
update report_private.sales_settings set price_krw = 2900 where singleton;
