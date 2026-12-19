# DevOps with Kubernetes

## Exercise 3.9 — DBaaS vs. Self-Hosted (DIY) Databases in Kubernetes

In practice, the debate between *DBaaS* (Cloud SQL, RDS, etc.) and *DIY* (StatefulSets, PVCs, self-managed backups) is rarely settled by theory—it comes down to who ends up paying the bill at 3 a.m. when something breaks.

### 1. Initial Setup (Effort and Costs)
* *DBaaS:* Fast to get off the ground. Picking an engine, sizing the instance, wiring up a private network, and enabling backups takes minutes. The catch is that the baseline cost is higher from day one—you are paying for managed availability, provisioned IOPS, and the provider's margin on top of raw compute.
* *DIY:* Takes significantly more upfront work: defining a `StorageClass`, configuring `ReadWriteOnce` volumes, tuning memory limits, handling secrets, locking down network policies, and testing `Recreate` strategies so pods don't deadlock during rescheduling. Raw infrastructure looks cheaper on paper, but the hidden cost in engineering hours adds * up fast.

### 2. Maintenance and Day-to-Day Operations
* *DBaaS:* Offloads OS patching, automatic failover, read replicas, and maintenance windows. The trade-off is running into provider quotas, subtle latency between your VPC and cluster, or administrative ceilings you cannot tune away.
* *DIY:* Gives you full control over engine flags, disk layout, and topology—but you own every single problem: minor and major upgrades, recovery from abrupt node crashes, disk pressure, and on-call pages.

### 3. Backups and Recovery
* *DBaaS:* Usually ships with automated snapshots and point-in-time recovery (PITR) * baked in, with a straightforward restore flow. The friction shows up when you need to migrate large datasets out, move across regions, or escape vendor-specific formats.
* *DIY:* Relies on `CronJob`s, native dumps (like `pg_dump`* ), or CSI volume snapshots shipped to object storage. It is flexible and inexpensive to design, but until you actually test a full restore on a regular schedule, a backup is just an assumption.

### 4. Ease of Use and Decision Criteria
* *DBaaS* makes the most sense when the team is small, the data is business-critical, and you value predictable SLAs over deep engine customization* .
* *DIY* fits better in labs, air-gapped or strict data-sovereignty environments, or at a scale where DBaaS egress and licensing costs genuinely stop making sense.

*Practical takeaway:* For standard production workloads on Kubernetes, *DBaaS* is usually the sensible default; *DIY* earns its keep when strict technical control or unit economics truly demand it.
