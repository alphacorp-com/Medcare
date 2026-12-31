// Permissions finer than a licensed module: granted per user in the permission matrix, but
// active only while their parent module is active for the tenant (no separate licence).
// MODULE_HIV keeps HIV / PMTCT / hepatitis / STI records (highly sensitive) away from staff
// who only need the other disease programs.
// MODULE_RMA3 is the RMA3 monthly form (read / update to enter, validate to lock a month):
// a reporting duty of every facility, hence attached to the core patient module.
// MODULE_ANALYTICS is "Data and trends": read shows the monthly series, validate lets the
// holder produce an anonymised export meant to leave the facility (docs/adr/0014). It reads
// across every module, hence attached to the core patient module rather than to one of them.
// MODULE_HR is staff leave: read shows every request and balance, create files a request for
// someone, update sets balances, validate decides (docs/adr/0020). Asking for one's own leave
// needs none of them.
export const SUB_MODULE_PARENT: Readonly<Record<string, string>> = {
  MODULE_HIV: "MODULE_DISEASE_PROGRAMS",
  MODULE_RMA3: "MODULE_CORE_PATIENT",
  MODULE_ANALYTICS: "MODULE_CORE_PATIENT",
  MODULE_HR: "MODULE_PLANNING",
};
