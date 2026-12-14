# Informes del proyecto

Revisiones del código hechas con agentes de Claude Code, guardadas como
evidencia de cómo se fue decidiendo qué mejorar. Son fotos de un momento: lo
que encontraron ya se resolvió en los PRs que se indican.

| Informe | Qué revisó | Qué salió de ahí |
|---|---|---|
| [Auditoría del repositorio](auditoria-2026-11-19.md) (2026-11-19) | Pruebas y CI, seguridad, arquitectura y documentación, con el plugin [auditor-repo](https://github.com/LaskerOne/auditor-repo). Puntaje inicial 6,8/10. | README (#19), dependencias y vigilancia (#9, #13, #28), lint (#29), y pruebas en todo `lib`, fórmulas fuera de las pantallas y cabeceras de seguridad (#31). |
| [Patrones de diseño](patrones-2026-11-23.md) (2026-11-23) | Qué patrones GoF ya usa la app y cuáles le hacen falta, con el plugin [patrones-diseno](https://github.com/LaskerOne/patrones-diseno). | Ningún patrón nuevo: seis reglas duplicadas pasaron a funciones puras en `lib` (#10, #11). |

Los informes que usan datos reales del hogar no se versionan: el repositorio es
público (ver `.gitignore`).
