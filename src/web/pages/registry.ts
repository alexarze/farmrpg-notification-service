export const pageDefinitions = {
  home: {
    title: 'FarmRPG Notification Setup',
    scriptName: 'home',
    entryFile: 'pages/home.tsx',
  },
  debug: {
    title: 'FarmRPG Debug Dashboard',
    scriptName: 'debug',
    entryFile: 'pages/debug.tsx',
  },
} as const;

export type PageId = keyof typeof pageDefinitions;

export function getPageDefinition(pageId: PageId) {
  return pageDefinitions[pageId];
}