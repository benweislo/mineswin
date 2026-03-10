# MINESWIN — Design Document

## Concept
Minesweeper-inspired gambling game. Pixel-art neon aesthetic. Vanilla HTML/CSS/JS.

## Game Mechanics

### Flow
1. Joueur choisit un palier de mise (4 niveaux)
2. Grille générée avec gems (pixels gagnants), mines, cases vides
3. Clic sur une case :
   - **Gem** → gain = mise × multiplicateur. Le multiplicateur monte.
   - **Mine** → perte de la mise + gains accumulés cette partie.
   - **Vide** → clic consommé, rien ne se passe.
4. Après chaque clic (sauf mine) : **CASH OUT** ou **CONTINUE** (+5 crédits)
5. Cash out → gains ajoutés au solde

### Paliers

| Palier  | Mise | Grille   | Gems | Mines | Vides | Chance gem |
|---------|------|----------|------|-------|-------|------------|
| Bronze  | 10   | 8×8 (64) | 1    | 15    | 48    | ~1.5%      |
| Silver  | 25   | 6×6 (36) | 1-2  | 8     | 26-27 | ~4%        |
| Gold    | 50   | 4×4 (16) | 2-3  | 4     | 9-11  | ~16%       |
| Diamond | 100  | 3×3 (9)  | 2-3  | 2     | 4-5   | ~28%       |

### Multiplicateurs (visibles)
x1.5 → x2 → x3 → x5 → x10

### Crédits
- Départ : 300 crédits
- Coût continue : +5 crédits par clic supplémentaire
- Game Over : crédits < 10 → bouton RESTART (reset 300)

### Pénalité mine
Perte des gains accumulés de la partie en cours + la mise initiale. Le solde global reste intact.

## Génération de grille
1. Créer tableau 2D rempli de 'empty'
2. Placer les mines aléatoirement (quantité selon palier)
3. Placer les gems aléatoirement (rand entre min/max du palier)
4. Mélange Fisher-Yates sur les positions

## Game Loop

### Phase BETTING
- Sélection palier (grisé si crédits insuffisants)
- PLAY → débiter crédits, générer grille

### Phase PLAYING
- Clic case → révéler
- Gem : animation verte, gain, proposer CASH OUT / CONTINUE
- Mine : révéler toutes les cases, animation explosion, retour BETTING
- Vide : révéler en gris, proposer CASH OUT / CONTINUE

### Phase CASH OUT
- Gains → solde
- Animation pluie dorée
- Révéler toutes les cases
- Retour BETTING

## Design Visuel

### Palette néon-rétro
- Fond : #0a0a0f (noir profond) + grain CRT
- Grille : relief pixel-art gris (#8e8e8e), glow néon au hover
- Gem : vert fluo (#39ff14), pulse lumineuse
- Mine : rouge néon (#ff1744), flash + shake
- Case vide révélée : gris sombre (#2a2a3a)
- Case non-révélée : dégradé gris 3D, lueur violette (#b44dff) au hover
- Or/Crédits : doré (#ffd700)
- Texte : blanc cassé (#e0e0e0), pixel font

### Animations
- Cases : enfoncement 3D au clic
- Gem : explosion particules vertes + "cha-ching"
- Mine : écran shake + flash rouge + fissures
- Cash out : pluie de pixels dorés
- Scanlines CRT subtiles

## Architecture

```
mineswin/
├── index.html
├── css/style.css
├── js/
│   ├── game.js    (logique pure, zéro DOM)
│   ├── ui.js      (rendu, animations, interactions)
│   └── audio.js   (Web Audio API, sons 8-bit synthétisés)
├── fonts/pixel.woff2
└── img/favicon.png
```

- ES modules (type="module")
- Pas de bundler, pas de build step
- Mobile-first, testé dans Chrome
