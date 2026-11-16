/** Tarefas (documento geral v1.3, secção 7). */
export type StatusCategory = 'por-fazer' | 'em-curso' | 'concluido' | 'cancelado';

export type Priority = 'urgente' | 'alta' | 'normal' | 'baixa' | null;

export type RecurrenceMode = 'agenda' | 'ao-concluir' | 'dias-apos-concluir';

export interface TaskStatus {
  id: string;
  name: string;
  category: StatusCategory;
}
