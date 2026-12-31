## Soma 1.6.0

Soma 1.6.0 met l'accent sur un installateur plus léger, des catalogues exacts et une chaîne de publication auditable de bout en bout.

### Points clés

- L'installateur Windows passe d'environ 424 MiB à environ 275 MiB, et l'empreinte installée d'environ 1,16 GiB à environ 0,95 GiB. L'environnement Python par défaut est désormais téléchargé à la première utilisation du Notebook, avec progression, reprise et vérification SHA-256 ; R et les autres versions de Python restent à la demande.
- Le catalogue produit contient 1 052 éléments indexés : 578 compétences officielles Soma (25 préinstallées et 553 disponibles via 19 paquets d'installation) et 474 compétences Soma Cloud réparties dans 28 domaines de recherche. 1 048 sont visibles dans la bibliothèque de compétences. Trois compétences bureautiques propriétaires d'Anthropic sont mises en quarantaine, car leur licence d'origine interdit leur redistribution.
- La bibliothèque de spécialistes contient 38 spécialistes : 3 préinstallés et 35 installables à la demande.
- La bibliothèque de ressources contient 248 sources de données accessibles via 37 connecteurs.
- Les catalogues générés, les chiffres du site et les métadonnées de publication sont désormais vérifiés par rapport aux données sources. Les tests de permissions, d'objectif de session et d'inventaire d'outils ont été corrigés ; l'arbre de publication passe TypeScript et ESLint.

### Mise à niveau

- Les projets et l'historique de recherche existants sont conservés.
- L'installateur n'est toujours pas signé. Téléchargez-le depuis le site officiel et vérifiez son SHA-256 avant l'installation.
