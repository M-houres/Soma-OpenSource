## Soma 1.4

Soma 1.4 est la première version publique : une installation plus légère et plus rapide, avec une facturation explicable et rapprochable depuis le grand livre.

### Points clés

- Les points et la facturation sont désormais auditables de bout en bout : les prix conservent un historique de versions en ajout seul, chaque débit enregistre la version de prix utilisée, et les opérations peuvent rapprocher soldes, consommation, recharges et remboursements dans un seul rapport.
- L'admission à faible solde suit le seuil de confiance de 20 yuans. Au-dessus, Soma exige seulement un solde positif ; au seuil ou en dessous, la requête réserve une estimation avant exécution.
- Les appels livrés sont réglés selon l'usage réel. Si l'usage dépasse le solde restant, le compte peut devenir négatif ; les nouveaux appels renvoient 402 jusqu'à la recharge.
- L'installateur fait environ 424 MiB et l'installation environ 1,139 MiB. L'environnement Python par défaut est fourni avec l'installateur : une première installation peut donc créer son environnement d'analyse sans réseau ; R et les autres versions de Python restent téléchargés à la demande.
- 16 experts de recherche sont inclus (3 préinstallés, 13 à la demande). Ils sont disponibles dans le sélecteur d'experts dès la première installation, sans passer par la place de marché en ligne.
- Les tâches planifiées et le mode objectif ne font volontairement pas partie de la 1.4. Les données locales existantes sont conservées, mais ces fonctions ne sont ni exposées ni exécutées.

### Installation

- Téléchargez l'installateur Windows et `SHA256SUMS.txt` depuis la [page de téléchargement officielle](https://soma.restin.top/download.html).
- Cette version peut ne pas être signée. Si Windows affiche un éditeur inconnu, vérifiez le SHA-256 avant l'installation.

