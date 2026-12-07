/** Módulos do e-Connecta e respetiva cor (documento geral, secção 3). */
export const MODULES = [
  { id: 'inicio', label: 'e-Connecta Início', color: 'blue' },
  { id: 'mail', label: 'e-Connecta Mail', color: 'violet' },
  { id: 'tarefas', label: 'e-Connecta Tarefas', color: 'turquoise' },
  { id: 'projetos', label: 'e-Connecta Projetos', color: 'green' },
  { id: 'calendario', label: 'e-Connecta Calendário', color: 'coral' },
  { id: 'contactos', label: 'e-Connecta Contactos', color: 'yellow' },
  { id: 'drive', label: 'e-Connecta Drive', color: 'teal' },
  { id: 'assistente', label: 'e-Connecta Assistente', color: 'gradient' },
  { id: 'definicoes', label: 'e-Connecta Definições', color: 'gray' },
] as const;

export type ModuleId = (typeof MODULES)[number]['id'];
