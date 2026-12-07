# Segurança

Regras base (documento geral, secção 12):

- Nenhuma palavra-passe, token ou chave fica em ficheiros do repositório. Só existe `.env.example`, sem valores reais.
- Credenciais IMAP/SMTP e tokens OAuth ficam cifrados no servidor ou no cofre do sistema operativo (desktop).
- TLS obrigatório e verificação rigorosa de certificados: o e-Connecta não ignora certificados inválidos.
- HTML e SVG sanitizados; HTML de e-mail em `iframe sandbox`; sem scripts.
- O e-Connecta nunca executa macros de documentos Office.
