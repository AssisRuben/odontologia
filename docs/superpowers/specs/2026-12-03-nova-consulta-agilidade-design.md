# Nova consulta mais rápida: duração, foco no paciente e paciente novo — design curto

**Por quê.** A dentista sabe o início e quanto tempo a consulta leva, mas não quer calcular o fim. Também quer digitar o paciente assim que abre a janela, e cadastrar um paciente novo sem sair da agenda pelo menu.

## Abordagens consideradas (paciente novo)
- A. Atalho rápido na lista (nome + telefone) — rápido, cadastro incompleto até completar no prontuário.
- B. Link para o cadastro completo por cima da Nova consulta — completo, mais lento.
- **Escolhido pelo usuário: as duas juntas.**

## Decidido
### Duração (opcional)
- Continua como hoje: fim = início + 30 min; botões de 15 min e relógio iguais.
- Novo campo **Duração** (lista: 15 min, 30 min, 45 min, 1h, 1h15, 1h30, 2h, 2h30, 3h), mostrando a duração atual (Fim − Início). Escolher uma duração recalcula o Fim.
- Fim mudado no relógio → a Duração mostra o novo tempo (ex.: "1h10", entra na lista).
- Decisão minha: depois que a dentista escolhe uma duração, mudar o início mantém essa duração; sem escolher, vale a regra de hoje (Nova consulta: +30 min; Editar consulta: o fim não muda). Mudar o Fim no relógio volta à regra de hoje.
- Também na **Editar consulta**.
- Linha Data | Início | Duração | Fim no computador; duas linhas de dois campos no celular.

### Cursor no Paciente
- Ao abrir, o cursor vai para Paciente, só no computador (no celular o teclado cobriria a janela) e só quando a janela não abre com paciente já escolhido.
- Decisão minha: esse foco automático não abre a lista de pacientes (só digitar ou clicar abre).

### Paciente novo
- Digitando 2 letras ou mais, o fim da lista mostra "+ Cadastrar "<texto>" como paciente novo". Clicar mostra ali mesmo Nome (preenchido) e Telefone, com Cadastrar e Cancelar; o paciente é criado e fica escolhido na consulta.
- Link **Cadastrar paciente** ao lado do título do campo abre a janela de cadastro completo (a mesma da tela de Pacientes), com nome e telefone já digitados; ao salvar, o paciente volta escolhido.
- Sem permissão de alterar pacientes: nem atalho nem link.
- O paciente novo entra na lista da agenda sem recarregar a página.

## Fora do escopo
- Aviso de paciente já cadastrado com o mesmo telefone.
- Mudar a duração padrão de 30 min.
