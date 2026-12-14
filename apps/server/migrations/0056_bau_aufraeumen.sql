-- Up Migration

-- Der stündliche Aufräumauftrag (Worker, Rolle signage_jobs) behält nur die letzten Bau-Aufträge (samt Protokoll).
GRANT DELETE ON bau_auftraege TO signage_jobs;

-- Down Migration

REVOKE DELETE ON bau_auftraege FROM signage_jobs;
