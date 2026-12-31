## Soma 1.3.0

Cette version comble les derniers écarts du parcours utilisateur avant la disponibilité générale : points et recharge, annonces, mise en page de la zone de saisie et maîtrise des coûts de la passerelle de modèles.

### Points clés

- Lorsque les points manquent, Soma ouvre automatiquement la recharge une fois par compte. L’exécution s’arrête, les messages en file sont suspendus, l’avis indique les points requis et disponibles, et vous pouvez renvoyer après recharge.
- Les annonces s’affichent une par une, enregistrent leur état fermé, se rafraîchissent lorsque Soma reprend le focus et ne gênent pas les fenêtres de connexion, compte, activité, guide et code d’échange.
- Les points d’essai apparaissent dans la barre latérale et le menu du compte avec le solde restant et la date d’expiration.
- La zone de saisie s’agrandit avec les textes multilignes. La fenêtre initiale s’adapte à la zone utile de l’écran et les commandes du bas restent accessibles en 1366×768 et aux autres résolutions courantes.
- La passerelle de modèles estime les tokens d’entrée avec un tokenizer et un budget borné pour les images, puis applique la limite de sortie du modèle géré avant de réserver des points. Les demandes courtes ne surréservent plus, tandis que les demandes riches en outils restent couvertes.
- La création de l’installateur vérifie le client Prisma généré pour éviter l’échec de démarrage dû à `readOnly` manquant. Les parcours des tâches planifiées et des fenêtres de projet disposent de nouveaux tests de régression de bout en bout.

### Installation

- Téléchargez l’installateur Windows et `SHA256SUMS.txt` depuis la [page officielle de téléchargement](https://soma.restin.top/download.html).
- Cet installateur n’est pas signé ; Windows peut afficher un avertissement d’éditeur inconnu. Vérifiez la valeur SHA-256 avant l’installation.
