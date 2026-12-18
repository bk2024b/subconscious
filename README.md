# Subconscious

App Android (APK) pour enregistrer tes propres notes vocales avec un prompteur, puis les lire en boucle, la nuit ou à tout moment.

8 catégories : About self, About objective, About powers, About perception, About godhood, Story of the creation, Reprogramming the body, About others.

## Obtenir l'APK avec GitHub

1. Crée un dépôt GitHub et envoie-y tout le contenu de ce dossier (branche `main`).
2. Ouvre l'onglet **Actions** : le workflow **Build APK** se lance à chaque push (ou lance-le à la main avec *Run workflow*).
3. Quand il est vert, ouvre l'exécution et télécharge l'artefact **subconscious-apk** (un zip contenant `app-debug.apk`).
4. Copie l'APK sur le téléphone et installe-le (autorise l'installation depuis cette source).

## Utilisation

- **Accueil** : les 8 catégories et leur statut. « Tout lire » lance la lecture.
- **Catégorie** : écris ou colle ton texte (sauvegardé automatiquement), puis « Enregistrer avec le prompteur ».
- **Prompteur** : compte à rebours de 3 secondes, défilement automatique (vitesse et taille réglables), pause et arrêt. Si plusieurs micros sont détectés, tu peux choisir lequel utiliser (micro du téléphone ou écouteurs).
- **Lecteur** : lecture dans l'ordre ou aléatoire, en boucle ou une fois, minuteur d'arrêt.
- **Réglages** : cocher et réordonner les catégories, volume, silence entre deux notes, minuteur par défaut.

Tout reste sur le téléphone (textes, enregistrements, réglages), sans compte ni cloud.

## Lecture toute la nuit

- La lecture tourne dans un service Android au premier plan (notification « Subconscious »).
- Dans les réglages Android : Applications, Subconscious, Batterie, **Sans restriction**.
- Autorise les notifications quand l'app le demande.

## Développement

```bash
npm install
npm run dev          # aperçu navigateur
npm run build        # compile l'app web
npx cap sync android # copie le build dans le projet Android
```

Stack : React, TypeScript, Vite, Capacitor 9. Identifiant : `com.bkgt.subconscious`.
