# Ejercicio 4.3 - Prometheus

Consulta para contar los pods creados por StatefulSets en el namespace `prometheus`:

```promql
sum(kube_pod_info{namespace="prometheus", created_by_kind="StatefulSet"})
```
