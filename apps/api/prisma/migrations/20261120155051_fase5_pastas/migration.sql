-- Fase 5: a mesma mensagem pode estar em pastas diferentes (ex.: Gmail, Caixa de entrada e Enviados).
DROP INDEX "EmailMessage_accountId_providerId_key";
CREATE UNIQUE INDEX "EmailMessage_accountId_folder_providerId_key" ON "EmailMessage"("accountId", "folder", "providerId");
