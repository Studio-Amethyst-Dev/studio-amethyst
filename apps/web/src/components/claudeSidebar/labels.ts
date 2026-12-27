// Both FR and EN catalogs live here; copy is authored in both languages by design.
/* oxlint-disable t3code/no-untranslated-copy */
import type { UiLanguage } from "../../i18n/localeSwitch";

export interface ClaudeSidebarLabels {
  readonly newThread: string;
  readonly recent: string;
  readonly modsInProgress: string;
  readonly projects: string;
  readonly discussions: string;
  readonly pinned: string;
  readonly pinnedProjects: string;
  readonly pinnedDiscussions: string;
  readonly emptyPinned: string;
  readonly rename: string;
  readonly pin: string;
  readonly unpin: string;
  readonly open: string;
  readonly save: string;
  readonly cancel: string;
  readonly addProject: string;
  readonly emptyRecent: string;
  readonly emptyProjects: string;
  readonly emptyDiscussions: string;
  readonly language: string;
  readonly dragHint: string;
}

const LABELS: Readonly<Record<UiLanguage, ClaudeSidebarLabels>> = {
  fr: {
    newThread: "Nouveau",
    recent: "Récents",
    modsInProgress: "Mods création",
    projects: "Projets",
    discussions: "Hors projet",
    pinned: "Épinglés",
    pinnedProjects: "Projets épinglés",
    pinnedDiscussions: "Discussions épinglées",
    emptyPinned: "Aucun élément épinglé",
    rename: "Renommer",
    pin: "Épingler",
    unpin: "Désépingler",
    open: "Ouvrir",
    save: "Enregistrer",
    cancel: "Annuler",
    addProject: "Ajouter un projet",
    emptyRecent: "Aucun élément récent",
    emptyProjects: "Aucun projet",
    emptyDiscussions: "Aucune discussion",
    language: "Langue",
    dragHint: "Glisser pour réorganiser",
  },
  en: {
    newThread: "New",
    recent: "Recent",
    modsInProgress: "Mods creation",
    projects: "Projects",
    discussions: "No project",
    pinned: "Pinned",
    pinnedProjects: "Pinned projects",
    pinnedDiscussions: "Pinned discussions",
    emptyPinned: "Nothing pinned",
    rename: "Rename",
    pin: "Pin",
    unpin: "Unpin",
    open: "Open",
    save: "Save",
    cancel: "Cancel",
    addProject: "Add project",
    emptyRecent: "No recent items",
    emptyProjects: "No projects",
    emptyDiscussions: "No discussions",
    language: "Language",
    dragHint: "Drag to reorder",
  },
};

export function claudeSidebarLabels(language: UiLanguage): ClaudeSidebarLabels {
  return LABELS[language];
}
