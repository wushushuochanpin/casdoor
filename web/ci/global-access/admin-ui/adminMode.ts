/**
 * @purpose Reflect the provider's single center-admin compatibility switch on existing pages.
 * @invariants The provider enforces its own policy. Only a successful server response for
 *   admin/identity can opt the UI in. No URL, storage key or client flag selects the mode.
 */
import * as React from "react";
import {getDefaultApplication} from "@/backend/OrganizationBackend";

export function legacyCenterAdmin(response: any): boolean {
  return response?.status === "ok" && response.data?.owner === "admin" &&
    response.data?.organization === "identity" && response.data2?.idcCenterAdminLoginEnabled === true;
}

export function useLegacyCenterAdmin(active: boolean): boolean | null {
  const [enabled, setEnabled] = React.useState<boolean | null>(null);
  React.useEffect(() => {
    if (!active) {
      setEnabled(null);
      return;
    }
    let current = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 5000);
    getDefaultApplication("admin", "identity", controller.signal)
      .then(legacyCenterAdmin, () => false)
      .then(value => {
        if (current) setEnabled(value);
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      current = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [active]);
  return active ? enabled : false;
}
