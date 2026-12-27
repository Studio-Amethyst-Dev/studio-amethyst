# Studio Amethyst — Advanced Edition of T3 Code

> 🌐 **Langue / Language :** [🇫🇷 Français](#français) • [🇬🇧 English](#english)

---

<a name="français"></a>

## 🇫🇷 Français

**Studio Amethyst** est une édition personnalisée, moddable et enrichie de **T3 Code**. Elle permet de piloter plusieurs intelligences artificielles (Claude Code, OpenAI/Codex, Gemini, GitHub Copilot, Cursor, OpenRouter et Ollama) tout en offrant un contrôle complet sur les sessions, la file d’attente, les tokens et l’environnement de travail.

### Fonctionnalités exclusives de Studio Amethyst

#### Nouveautés de la version Alpha 1.2

- **Choix de la langue au premier lancement** : un premier écran propose le français ou l’anglais, puis l’assistant de bienvenue en quatre étapes continue dans la langue choisie, avec import des paramètres existants.
- **Nouvelle identité visuelle** : logo cristal d’améthyste, typographies _Unbounded_ et _Bodoni Moda_, écran de démarrage en escalier, icône Windows et menu Démarrer.
- **Notifications Windows natives** : de vraies bannières sur le bureau, même fenêtre réduite, y compris quand l’IA demande un choix ; erreurs affichées 7 secondes avec « Voir les logs », badge rouge persistant sur les Logs et volume des alertes doublé.
- **Mode Duo suivi par onglet** : statut _En cours_ ou _Terminée_ sous l’icône Duo de chaque onglet.
- **Barre latérale modulable** : accès rapides en haut (suggestion, logs, bug), sections déplaçables dont _Épinglés_ et _Supprimés récemment_, et nouveau compte IA à côté du compte actif.
- **Atelier des Mods en onglet** : gestion, import et création de mods `.amethystmod`, avec la section _Mods création_ dans la barre latérale.
- **Onglet Skills amélioré** : _Installation facile (lien)_ sous _Nouveau skill_, import d’un fichier `.md` ou d’un dossier complet depuis la fenêtre _Nouveau skill_, et ouverture du dossier `~/.claude/skills` (créé au besoin) dans l’application de bureau.
- **Relance automatique des agents** : une exécution plantée, en boucle ou silencieuse est relancée jusqu’à trois fois, avec le compteur de tentatives. Les relances vont dans les logs secondaires ; seul un échec définitif va dans les logs essentiels.
- **Commandes lentes sous Windows** : avec Claude Code, une commande qui dépasse 90 secondes passe en arrière-plan et l’agent reprend la main ; il a pour consigne de ne pas lancer les suites de tests globales.
- **Double système de mises à jour** : Studio Amethyst et T3 Code, restauration d’une version antérieure (installation depuis le dossier source) et pop-up des nouveautés après chaque mise à jour.
- **GitHub officiel et soutien** : liens vers le dépôt et rappel pour donner une étoile ⭐.

#### Multi-IA, onglets et productivité

- **Mode Duo Multi-IA** : envoie un même message à deux à quatre IA simultanément et affiche leurs réponses côte à côte, avec le nombre de tokens et un chronomètre pour chacune. Vous pouvez ainsi comparer les résultats et conserver la meilleure réponse.
- **Onglets de discussions et de projets** : permet de garder plusieurs discussions et projets ouverts en parallèle, chacun étant associé à son propre connecteur, compte et modèle.
- **File de prompts — suivi et ajouts en temps réel** : affiche chaque prompt selon son état (terminé, en cours ou en attente) et permet d’en ajouter à tout moment, en choisissant le compte et le modèle à utiliser.
- **Enchaînement automatique des prompts** : lance automatiquement le prompt suivant dès que la réponse précédente est terminée, y compris dans une discussion inactive, tant que la file n’est pas en pause.
- **File d’attente automatique et surveillance (watchdog)** : exécute les prompts en attente les uns après les autres, patiente automatiquement lorsque le quota est atteint et relance jusqu’à trois fois une tâche bloquée ou qui tourne en boucle.
- **Arrêt ou mise en veille automatique en fin de tâche** : éteint l’ordinateur ou le met en veille à la fin de la dernière réponse ou du dernier prompt de la file. Un bandeau affiche un compte à rebours qui peut être annulé.
- **Connexion des comptes en un clic** : connecte Claude, Google Antigravity, ChatGPT, OpenRouter ou Ollama sans passer par le terminal. L’état de connexion est affiché et une reconnexion immédiate est proposée en cas d’expiration.
- **Noms de comptes personnalisés et sélecteurs rapides** : permet de renommer librement chaque compte connecté et de changer d’agent, de compte, de niveau de raisonnement, de projet, de machine ou de mode d’exécution directement depuis la zone de saisie.
- **Infobulles des connecteurs** : affiche le nom de l’agent et du compte associés au survol de chaque logo de connecteur.

#### Projets, documents et skills

- **Barre latérale Studio et liste unifiée** : organise les projets et les discussions à l’aide d’épingles, d’une liste des éléments récents et d’un classement par glisser-déposer. Cette barre s’affiche à côté de la barre latérale d’origine de T3 Code et les deux vues sont synchronisées en temps réel.
- **Page Projet, instructions globales et documents associés** : regroupe au même endroit les instructions du projet, les documents de référence (jusqu’à 5 Mo par fichier, ajoutés par glisser-déposer, sélection de fichier ou chemin) ainsi que toutes les discussions du projet. La date d’ajout de chaque document est indiquée.
- **Instructions par discussion et export** : permet d’attribuer des instructions spécifiques à une discussion, de l’exporter au format `.txt` ou de la supprimer en un clic.
- **Détails de la discussion et historique des prompts** : rassemble les informations sur la machine, le dossier local, les actions, la branche Git, les modifications, les agents et l’historique numéroté et horodaté des prompts. Celui-ci propose un filtre, un accès direct à chaque demande et une fonction de copie au survol.
- **Réponse, recherche et autocomplétion** : permet de citer un message, de rechercher dans la discussion active (`Ctrl+Alt+F`) ou dans toutes les discussions (`Ctrl+Alt+K`) à l’aide de filtres, et de compléter automatiquement les commandes `/`, les mentions `@` et les références `#` pendant la saisie.
- **Bibliothèque de skills et installation par lien** : permet d’enregistrer des consignes réutilisables, de consulter les skills de la bibliothèque ainsi que ceux de Claude Code et d’OpenCode, et d’installer de nouveaux skills depuis GitHub, `skills.sh`, npm ou un lien vers un fichier `SKILL.md`.
- **Inspecteur `/my-skills` et diagnostic des échecs** : lit les fichiers `SKILL.md` installés et affiche dans la discussion leurs commandes, leur rôle et des exemples à copier, sans consommer de tokens IA. Il peut également diagnostiquer et réinstaller les skills qui ont échoué.
- **Applications connectées (CLI-Anything)** : permet aux agents de piloter les logiciels installés sur l’ordinateur, avec un test de connexion et des journaux dédiés.

#### Optimisation des tokens, compaction, quotas et coûts

- **Économie de tokens et compteur des tokens économisés** : réduit la consommation de tokens pour chaque demande, à l’échelle d’un projet ou d’une discussion, et affiche sous chaque réponse le nombre de tokens consommés et économisés.
- **Compaction intégrée, gratuite ou payante, et état de la mémoire** : permet de choisir entre la compaction native de T3 Code, un résumé local hors ligne, Ollama, OpenRouter `:free`, Gemini, Claude-Mem Cloud Sync ou un modèle rapide payant. L’état de la connexion ainsi que celui de la mémoire locale ou cloud sont également affichés.
- **Pré-calcul haute précision et auto-calibration** : estime avant l’envoi le nombre de tokens, le temps de réponse et l’impact sur la limite de session. Le calcul tient compte du français, de l’anglais, du code, des instructions propres à chaque connecteur et des outils de l’agent. Il s’affine automatiquement après chaque réponse.
- **Suivi en direct des tokens et du temps** : actualise chaque seconde le temps écoulé, le nombre de tokens et le temps restant. Le décompte prend d’abord en compte le temps de réflexion, puis la vitesse réelle de rédaction, sans jamais augmenter.
- **Carte d’abonnement ou portefeuille API** : affiche les jauges de consommation sur cinq heures et à la semaine pour un abonnement. Pour un compte facturé à l’usage, l’affichage bascule automatiquement sur le solde API, le coût du dernier message, le coût de la discussion, le coût depuis l’ouverture de l’application et les tokens économisés.
- **Forfait, devise, solde API et quotas personnalisables** : permet de corriger le forfait détecté, de saisir le prix réellement payé dans sa devise, d’actualiser le solde API et de suivre les limites jusqu’à leur renouvellement automatique, à la seconde près. Des alertes visuelles et sonores signalent les dépassements.

#### Modding, mises à jour sécurisées et fiabilité

- **Atelier de mods (`.amethystmod`) et bouton de relancement** : permet de créer, d’installer, d’activer et d’exporter des mods regroupant dans un seul fichier un thème, un panneau personnalisé, des commandes slash, des skills et un prompt système. Un bouton permet de relancer Studio Amethyst pour appliquer les changements.
- **Sauvegarde complète, migration et mises à jour sécurisées** : stocke les données utilisateur dans un dossier dédié afin que les mises à jour et les recompilations ne les suppriment pas. Les anciens paramètres sont mis à niveau automatiquement. Il est également possible d’exporter ou d’importer une sauvegarde complète (`.amethystbackup`) et de migrer depuis une installation standard de T3 Code.
- **Centre de journaux et séparation des alertes** : centralise les erreurs des modules Studio, les échecs des skills, les problèmes de connecteurs et les alertes de session. Les journaux incluent des détails techniques et peuvent être exportés ou supprimés. Les erreurs bloquantes sont distinguées des diagnostics secondaires.
- **Modules Studio isolés et rapports d’erreur** : isole chaque panneau Studio afin qu’une erreur locale n’interrompe ni la discussion ni la fenêtre. Chaque module peut être réinitialisé immédiatement et son rapport technique complet peut être copié en un clic.
- **Corbeille « Supprimés récemment »** : conserve les projets et les discussions supprimés dans une corbeille configurable, avec un compte à rebours avant leur suppression définitive et une restauration en un clic.
- **Thème Amethyst, éditeur personnalisé, guide interactif et notifications** : permet de personnaliser les couleurs du thème sombre Amethyst avec un aperçu en direct, de basculer entre le français et l’anglais (`FR / EN`) et de configurer le comportement au démarrage. Le guide interactif met en évidence chaque fonctionnalité à l’aide de l’option « Aller à la fonctionnalité ». Des infobulles concises sont disponibles sur les icônes et les boutons (Pause, Reprendre, Répondre, etc.). Huit alertes sonores et notifications Windows peuvent être configurées indépendamment.

---

<a name="english"></a>

## 🇬🇧 English

**Studio Amethyst** is a customized, moddable, feature-rich edition of **T3 Code**. It lets you orchestrate multiple AI agents (Claude Code, OpenAI/Codex, Gemini, GitHub Copilot, Cursor, OpenRouter, and Ollama) while giving you comprehensive control over sessions, prompt queues, token usage, and your working environment.

### Exclusive Studio Amethyst Features

#### New in Alpha 1.2

- **Language Choice on First Launch**: a first screen offers French or English, then the four-step welcome continues in that language, with import of existing settings.
- **New Visual Identity**: amethyst crystal logo, _Unbounded_ and _Bodoni Moda_ typography, stepped start screen, Windows and Start menu icon.
- **Native Windows Notifications**: real desktop banners even when the window is minimized, including when the AI asks you to choose; errors shown for 7 seconds with “View logs”, a persistent red badge on Logs, and doubled alert volume.
- **Per-Tab Duo Status**: _In progress_ or _Finished_ under the Duo icon of each tab.
- **Modular Sidebar**: quick actions at the top (suggestion, logs, bug), movable sections including _Pinned_ and _Recently deleted_, and a new AI account beside the active account.
- **Mod Workshop in a Tab**: manage, import, and create `.amethystmod` mods, with the _Mods création_ section in the sidebar.
- **Improved Skills Tab**: _Easy install (link)_ under _New skill_, import of a `.md` file or a whole folder from the _New skill_ window, and the desktop app opens `~/.claude/skills`, creating it if needed.
- **Automatic Agent Restart**: a failed, looping, or silent run is restarted up to three times, with an attempt counter. Restarts go to the secondary logs; only a final failure reaches the essential logs.
- **Slow Commands on Windows**: with Claude Code, a command running longer than 90 seconds moves to the background and the agent regains control; it is instructed not to run repository-wide test suites.
- **Two Update Channels**: Studio Amethyst and T3 Code, restore of an earlier version (installs run from source), and a what’s-new pop-up after each update.
- **Official GitHub and Support**: links to the repository and a reminder to give a star ⭐.

#### Multi-AI, Tabs, and Productivity

- **Multi-AI Duo Mode**: sends the same prompt to two to four AI models simultaneously and displays their responses side by side, with token counts and a timer for each. This makes it easy to compare results and keep the best response.
- **Tabs for Threads and Projects**: keeps multiple threads and projects open in parallel, each connected to its own connector, account, and model.
- **Prompt Queue — Live Tracking and Additions**: displays every prompt by status (completed, running, or queued) and lets you add new prompts at any time, with a choice of account and model.
- **Automatic Prompt Chaining**: automatically starts the next queued prompt as soon as the previous response is complete, including in inactive threads, until the queue is paused.
- **Automatic Queue and Watchdog**: runs queued prompts sequentially, automatically waits when a quota is reached, and retries stalled or looping tasks up to three times.
- **Automatic Shutdown or Sleep on Completion**: shuts down the computer or puts it to sleep when the final response or queued prompt is complete. A countdown banner is displayed and can be canceled.
- **One-Click Account Sign-In**: connects Claude, Google Antigravity, ChatGPT, OpenRouter, or Ollama without using a terminal. Connection status is displayed, and immediate reconnection is available if a session expires.
- **Custom Account Names and Quick Selectors**: lets you rename connected accounts and switch agents, accounts, reasoning levels, projects, machines, or execution modes directly from the prompt composer.
- **Connector Tooltips**: displays the agent and account associated with each connector logo when you hover over it.

#### Projects, Documents, and Skills

- **Studio Sidebar and Unified Thread List**: organizes projects and threads with pinned items, recent items, and drag-and-drop sorting. It appears alongside the original T3 Code sidebar, and both views stay synchronized in real time.
- **Project Page, Global Instructions, and Attached Documents**: brings project instructions, reference documents (up to 5 MB per file, added by drag-and-drop, file picker, or path), and all project threads together in one place. Each document’s upload date is displayed.
- **Per-Thread Instructions and Export**: lets you assign instructions to an individual thread, export it as a `.txt` file, or delete it with one click.
- **Thread Details and Prompt History**: brings together machine information, the local folder, actions, Git branch, changes, agents, and a numbered, timestamped prompt history. The history includes filtering, direct navigation to a prompt, and hover-to-copy.
- **Reply, Search, and Autocomplete**: lets you quote a message, search the active thread (`Ctrl+Alt+F`) or all threads (`Ctrl+Alt+K`) with filters, and autocomplete `/` commands, `@` mentions, and `#` references while typing.
- **Skills Library and Link-Based Installation**: lets you save reusable instructions, browse library skills alongside Claude Code and OpenCode skills, and install new skills from GitHub, `skills.sh`, npm, or a `SKILL.md` link.
- **`/my-skills` Inspector and Failure Diagnostics**: reads installed `SKILL.md` files and displays their commands, purpose, and copyable examples directly in the chat without using AI tokens. It can also diagnose and reinstall failed skills.
- **Connected Applications (CLI-Anything)**: lets agents control software installed on your computer, with built-in connection testing and dedicated logs.

#### Token Optimization, Compaction, Quotas, and Costs

- **Token Saver and Saved Token Counter**: reduces token usage for each request, at project or thread level, and displays the number of tokens consumed and saved beneath every response.
- **Built-In Free or Paid Compaction and Memory Status**: lets you choose between native T3 Code compaction, offline local summaries, Ollama, OpenRouter `:free`, Gemini, Claude-Mem Cloud Sync, or a fast paid model. Connection status and local or cloud memory status are also displayed.
- **High-Precision Pre-Calculation and Auto-Calibration**: estimates token usage, response time, and session quota impact before sending a prompt. It accounts for French, English, code, connector-specific instructions, and agent tools, then automatically refines its estimates after each response.
- **Live Token and Time Tracking**: updates elapsed time, token count, and remaining time every second. The countdown accounts for thinking time first, followed by the actual writing speed, and never increases.
- **Subscription Card or API Wallet**: displays five-hour and weekly usage gauges for subscription plans. For pay-as-you-go accounts, it automatically switches to show the API balance, last-message cost, thread cost, cost since the application was opened, and tokens saved.
- **Custom Plan, Currency, API Balance, and Quotas**: lets you correct the detected plan, enter the actual amount paid in your currency, refresh the API balance, and track limits down to the exact second of renewal. Visual and audio alerts indicate when a limit is exceeded.

#### Modding, Safe Updates, and Reliability

- **Mod Workshop (`.amethystmod`) and Relaunch Button**: lets you create, install, enable, and export mods that bundle a theme, custom panel, slash commands, skills, and system prompt into a single file. A button relaunches Studio Amethyst to apply the changes.
- **Full Backup, Migration, and Safe Updates**: stores user data in a dedicated folder so updates and rebuilds do not delete it. Legacy settings are upgraded automatically. You can also export or import a full backup (`.amethystbackup`) or migrate from a standard T3 Code installation.
- **Log Center and Alert Separation**: centralizes Studio module errors, skill failures, connector issues, and session alerts. Logs include technical details and can be exported or deleted. Critical errors are separated from secondary diagnostics.
- **Isolated Studio Modules and Error Reports**: isolates each Studio panel so a local error cannot interrupt the chat or application window. Each module can be reset immediately, and its full technical report can be copied with one click.
- **Recently Deleted Trash**: stores deleted projects and threads in a configurable trash bin, with a countdown before permanent deletion and one-click restoration.
- **Amethyst Theme, Custom Theme Editor, Interactive Guide, and Notifications**: lets you customize the Amethyst dark theme with a live preview, switch between French and English (`FR / EN`), and configure startup behavior. The interactive guide highlights each feature through the “Go to feature” option. Concise tooltips are available for icons and buttons (Pause, Resume, Reply, etc.). Eight independent sound alerts and Windows notifications can be configured.

---

## Credits and Attribution

- **Based on** the open-source T3 Code architecture: [pingdotgg/t3code](https://github.com/pingdotgg/t3code).
- **Designed and developed by** Studio-Amethyst-Dev, including the Studio Amethyst features, modular architecture, and product direction, with assistance from Google Gemini for software design and engineering and Claude Code for software development.
