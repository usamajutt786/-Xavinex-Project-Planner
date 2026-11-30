export type ChecklistCategory = 'business' | 'design' | 'technical';
export type ChecklistStatus = 'pending' | 'complete' | 'not_applicable';
export type RecordedChecklistStatus = Exclude<ChecklistStatus, 'pending'>;

export const checklistSections = [
  { id: 'business', label: 'Business Development' },
  { id: 'design', label: 'Designing' },
  { id: 'technical', label: 'Technical' },
] as const;

const businessItems = [
  ['project-locked', 'Project Locked'],
  ['scope', 'Documentation Prepared'],
  ['pm-assigned', 'PM Assigned'],
  ['developer-assigned', 'Developer Assigned'],
  ['docs-shared', 'Documentation Shared', 'Project document shared with the project manager and assigned developers.'],
  ['internal-meeting', 'Handover Meeting'],
  ['client-kickoff', 'Client Meeting', 'Initial client meeting led by the assigned designer or developer.'],
] as const;

const designItems = [
  ['problem', 'Problem Statement'],
  ['user-roles', 'User Roles'],
  ['user-functionalities', 'User Functionalities'],
  ['logo', 'Project Logo'],
  ['colors', 'Brand Colors'],
  ['references', 'Design References'],
  ['user-flow', 'User Flow'],
] as const;

export const technicalChecklistGroups = [
  {
    id: 'essential', label: 'Essential Requirements', items: [
      ['domain', 'Domain Access'],
      ['dns', 'DNS Access'],
      ['hosting-vps', 'Hosting / VPS'],
      ['source', 'GitHub / GitLab'],
      ['email-service', 'Email Service'],
      ['business-email', 'Business Email'],
    ],
  },
  {
    id: 'common', label: 'Common Requirements', items: [
      ['database', 'Database Access'],
      ['cloud-storage', 'Cloud Storage'],
      ['ai-keys', 'AI API Keys'],
      ['ai-agents', 'AI Agents'],
      ['authentication', 'Authentication'],
      ['payments', 'Payment Gateway'],
      ['analytics', 'Analytics'],
    ],
  },
] as const;

type TechnicalItem = (typeof technicalChecklistGroups)[number]['items'][number];
const technicalItems = technicalChecklistGroups.flatMap<TechnicalItem>(({ items }) => items);
const templates = { business: businessItems, design: designItems, technical: technicalItems } as const;
type TemplateId = (typeof templates)[ChecklistCategory][number][0];
export const templateChecklistIds = checklistSections.flatMap(({ id }) => templates[id].map(([itemId]) => itemId));

const legacyChecklistIds = [
  'docs-pm', 'docs-dev', 'docs-design', 'conversations', 'expectations', 'dependencies', 'milestones',
  'pm-tool', 'welcome', 'roadmap', 'communication', 'client-meeting', 'handover', 'users', 'hosting', 'server',
  'third-party', 'services', 'app-stores', 'billing', 'assets',
] as const;
export const storedChecklistIds = [...templateChecklistIds, ...legacyChecklistIds];

export interface CustomChecklistItem {
  id: string;
  category: ChecklistCategory;
  label: string;
  status: ChecklistStatus;
}

export interface ProjectChecklist {
  templateVersion?: 2;
  statuses: Partial<Record<(typeof storedChecklistIds)[number], RecordedChecklistStatus>>;
  customItems: CustomChecklistItem[];
}

export type ChecklistEdit = { itemId: string; status: ChecklistStatus } | { add: CustomChecklistItem };

export interface ChecklistItem {
  id: string;
  label: string;
  status: ChecklistStatus;
  help?: string;
}

function currentStatuses(checklist?: ProjectChecklist): ProjectChecklist['statuses'] {
  const statuses = checklist?.statuses ?? {};
  if (checklist?.templateVersion === 2) return statuses;

  const migrated = { ...statuses };
  function transfer(id: TemplateId, status?: RecordedChecklistStatus) {
    if (status && !migrated[id]) migrated[id] = status;
  }

  if (statuses['docs-pm'] && statuses['docs-pm'] === statuses['docs-dev']) {
    transfer('docs-shared', statuses['docs-pm']);
  }
  transfer('user-roles', statuses.users);
  transfer('user-functionalities', statuses.users);
  transfer('domain', statuses.hosting);
  if (statuses.hosting === 'complete' || statuses.server === 'complete') transfer('hosting-vps', 'complete');
  if (statuses.hosting === 'not_applicable' && statuses.server === 'not_applicable') transfer('hosting-vps', 'not_applicable');
  transfer('email-service', statuses.services);
  transfer('authentication', statuses.services);
  return migrated;
}

// Custom entries are requirement names. Reject common credential formats on both save paths.
export const checklistLabelMaxLength = 240;
const credentialPatterns = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/i,
  /[a-z][a-z\d+.-]*:\/\/[^\s/@]+:[^\s/@]+@/i,
  /\b(?:sk-(?:proj-)?[\w-]{12,}|[sr]k_(?:test|live)_[\w-]{12,}|gh[pousr]_[\w-]{12,}|github_pat_[\w-]{12,}|AKIA[A-Z0-9]{16}|AIza[\w-]{30,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)\b/i,
  /\b(?:password|passphrase|api[ _-]*key|(?:access[ _-]*)?token|client[ _-]*secret)\s*[:=]\s*\S/i,
];

export function checklistLabelIsSafe(label: string) {
  return !credentialPatterns.some((pattern) => pattern.test(label));
}

export function checklistItems(checklist?: ProjectChecklist, category?: ChecklistCategory): ChecklistItem[] {
  const statuses = currentStatuses(checklist);
  return [
    ...checklistSections.flatMap<ChecklistItem>(({ id }) => !category || id === category ? templates[id].map(([id, label, help]) => ({
      id, label, help, status: statuses[id] ?? 'pending',
    })) : []),
    ...(checklist?.customItems.filter((item) => !category || item.category === category) ?? []),
  ];
}

export function checklistProgress(items: readonly { status: ChecklistStatus }[]) {
  const applicable = items.filter((item) => item.status !== 'not_applicable');
  const complete = applicable.filter((item) => item.status === 'complete').length;
  const percent = complete === applicable.length ? 100 : Math.min(99, Math.round(100 * complete / applicable.length));
  return { complete, applicable: applicable.length, percent };
}

export function editChecklist(checklist: ProjectChecklist | undefined, edit: ChecklistEdit): ProjectChecklist {
  const current: ProjectChecklist = { templateVersion: 2, statuses: currentStatuses(checklist), customItems: checklist?.customItems ?? [] };
  if ('add' in edit) return { ...current, customItems: [...current.customItems, edit.add] };

  const template = templateChecklistIds.find((id) => id === edit.itemId);
  if (template) {
    const statuses = { ...current.statuses };
    if (edit.status === 'pending') delete statuses[template];
    else statuses[template] = edit.status;
    return { ...current, statuses };
  }
  return { ...current, customItems: current.customItems.map((item) => item.id === edit.itemId ? { ...item, status: edit.status } : item) };
}
