"""Read-only tenancy totals. Keep missing measurements distinct from zero."""
import re
import threading
import time
from datetime import datetime, timezone, timedelta
from .oci_firewall import clients


_lock = threading.Lock()
_last_request = {}


def allow_request(key):
    with _lock:
        now = time.monotonic()
        if now - _last_request.get(key, -60) < 60:
            return False
        _last_request[key] = now
        return True


def summary(account):
    now = datetime.now(timezone.utc)
    start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    end = start + timedelta(days=now.day)
    result = dict(month=start.strftime("%Y-%m"),
                  services=None, cpu=None, ram=None, errors=[])
    try:
        oci, tenant, config, kwargs = clients(account)
        client = oci.usage_api.UsageapiClient(config, timeout=(5, 15), **kwargs)
    except Exception:
        result["errors"].append("OCI")
        return result

    def rows(kind, groups):
        request = oci.usage_api.models.RequestSummarizedUsagesDetails(
            tenant_id=tenant, time_usage_started=start, time_usage_ended=end,
            granularity="DAILY", query_type=kind, group_by=groups)
        page = None
        while True:
            response = client.request_summarized_usages(request, page=page, retry_strategy=oci.retry.NoneRetryStrategy())
            yield from response.data.items
            page = response.headers.get("opc-next-page")
            if not page:
                break

    try:
        services = {}
        for row in rows("COST", ["service"]):
            if row.computed_amount is None or not row.currency:
                continue
            group = services.setdefault(row.currency, {})
            name = row.service or "OCI"
            group[name] = group.get(name, 0) + float(row.computed_amount)
        result["services"] = services
    except Exception as exc:
        if getattr(exc, "status", None) in (401, 403, 404, 429):
            result["errors"].append(str(exc.status))
            return result
        result["errors"].append("COST")
    try:
        totals = {}
        for row in rows("USAGE", ["skuName", "unit"]):
            name = (row.sku_name or "").lower()
            if not re.search(r"\ba1\b", name) or row.computed_quantity is None:
                continue
            label = name + " " + (row.unit or "").lower()
            metric = "ram" if "memory" in label else "cpu" if "ocpu" in label else None
            if metric:
                totals[metric] = totals.get(metric, 0) + float(row.computed_quantity)
        result.update(totals)
    except Exception:
        result["errors"].append("USAGE")
    return result


def detect_plan(account):
    """Only return a plan when OCI reports one unambiguous subscription type."""
    try:
        oci, tenant, config, kwargs = clients(account)
        options = dict(kwargs, timeout=(3, 6), retry_strategy=oci.retry.NoneRetryStrategy())
        regions = oci.identity.IdentityClient(config, **options).list_region_subscriptions(tenant)
        home = next(r.region_name for r in regions.data if r.is_home_region)
        client = oci.osp_gateway.SubscriptionServiceClient(dict(config, region=home), **options)
        response = client.list_subscriptions(osp_home_region=home, compartment_id=tenant)
        if response.headers.get("opc-next-page"):
            return "unknown"
        plans = {item.plan_type for item in response.data.items}
        if len(plans) == 1:
            return {"FREE_TIER": "free", "PAYG": "paid"}.get(plans.pop(), "unknown")
    except Exception:
        # Subscription access is optional. Never expose payment details or SDK errors.
        pass
    return "unknown"
