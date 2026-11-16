/** Módulos do Connecta e respetiva cor (documento geral, secção 3). */
export const MODULES = [
  { id: 'inicio', label: 'Connecta Início', color: 'blue' },
  { id: 'mail', label: 'Connecta Mail', color: 'violet' },
  { id: 'tarefas', label: 'Connecta Tarefas', color: 'turquoise' },
  { id: 'projetos', label: 'Connecta Projetos', color: 'green' },
  { id: 'calendario', label: 'Connecta Calendário', color: 'coral' },
  { id: 'contactos', label: 'Connecta Contactos', color: 'yellow' },
  { id: 'drive', label: 'Connecta Drive', color: 'teal' },
  { id: 'assistente', label: 'Connecta Assistente', color: 'gradient' },
  { id: 'definicoes', label: 'Connecta Definições', color: 'gray' },
] as const;

export type ModuleId = (typeof MODULES)[number]['id'];
