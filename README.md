# DevOps with Kubernetes

Main submission repository for the **DevOps with Kubernetes** course (University of Helsinki).

## Submission Notes
- Most exercises were developed and validated locally using **k3d** (`k3d-devops-local`).
- Exercises **3.10** and **3.12** were omitted because they require billed Google Cloud Platform services (Cloud Storage and GKE Cloud Logging).

## Main Structure
- `manifests_3_11/`: Manifests with resource `requests` and `limits` (Exercise 3.11).
- `3.9/`: DBaaS vs. Self-Hosted comparison (Exercise 3.9).
- `.github/workflows/`: CI/CD workflows (including the environment cleanup workflow from Exercise 3.8).
- `log_output/`, `pingpong_app/`, `dummy-site/`, `broadcaster/`, `argocd/`, `nats/`: Applications and manifests from the different course modules.

## Tags
Submissions are tagged in the repository according to the exercise number (e.g., `3.8`, `3.11`, etc.).
