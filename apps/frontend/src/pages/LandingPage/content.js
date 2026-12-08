// Landing page copy and data. Keep every user-facing text here so sections stay layout-only.

export const NAV_LINKS = [
    { href: '#recursos', label: 'Recursos' },
    { href: '#como-funciona', label: 'Como funciona' },
    { href: '#precos', label: 'Preços' },
    { href: '#duvidas', label: 'Dúvidas' }
]

export const TRUST_FACTS = [
    { value: '24h', label: 'agenda aberta para seus clientes' },
    { value: '0', label: 'horários duplicados na agenda' },
    { value: '1 link', label: 'para divulgar no Instagram e WhatsApp' },
    { value: '100%', label: 'pensado para usar no celular' }
]

export const FEATURE_GROUPS = [
    {
        id: 'agenda',
        eyebrow: 'Agenda',
        title: 'Agendamento online que trabalha por você',
        text: 'Seu cliente reserva sozinho, a qualquer hora, e você só confere a agenda.',
        items: [
            { icon: 'calendar', title: 'Reserva 24 horas', text: 'O cliente escolhe serviço, dia e horário pelo celular, sem ligação e sem conversa perdida no WhatsApp.' },
            { icon: 'clock', title: 'Sem horário duplicado', text: 'A agenda respeita a duração de cada serviço e os seus horários de atendimento.' },
            { icon: 'link', title: 'Página com o seu nome', text: 'Um link próprio da sua barbearia para colocar na bio e mandar para os clientes.' }
        ]
    },
    {
        id: 'clientes',
        eyebrow: 'Clientes e serviços',
        title: 'Conheça quem senta na sua cadeira',
        text: 'Cadastro, histórico e lembretes para o cliente voltar no tempo certo.',
        items: [
            { icon: 'users', title: 'Clientes organizados', text: 'Cadastro e histórico de atendimentos de cada cliente em um só lugar.' },
            { icon: 'whatsapp', title: 'Lembrete de retorno', text: 'Veja quem está na hora de voltar e mande a mensagem pronta pelo WhatsApp.' },
            { icon: 'scissors', title: 'Serviços sob medida', text: 'Corte, barba, combos: cada serviço com o seu preço e a sua duração.' }
        ]
    },
    {
        id: 'financeiro',
        eyebrow: 'Financeiro e estoque',
        title: 'O dinheiro do dia, sem caderno',
        text: 'Saiba o que entrou, o que saiu e o que ainda tem na prateleira.',
        items: [
            { icon: 'wallet', title: 'Financeiro do dia', text: 'Pagamentos, despesas e estornos com o resumo do que entrou hoje.' },
            { icon: 'box', title: 'Produtos e estoque', text: 'Vende pomadas e afins? Controle estoque e vendas no mesmo painel. É opcional.' },
            { icon: 'receipt', title: 'Histórico confiável', text: 'Cada movimentação fica registrada para você fechar o mês sem surpresa.' }
        ]
    }
]

export const STEPS = [
    { title: 'Crie sua conta grátis', text: 'Informe o nome da barbearia e o seu telefone. Leva poucos minutos, e os primeiros 30 dias são grátis, sem cartão.' },
    { title: 'Cadastre serviços e horários', text: 'Corte, barba, preços, duração e os dias em que você atende.' },
    { title: 'Compartilhe seu link', text: 'Mande no WhatsApp, coloque na bio e deixe os clientes agendarem sozinhos.' }
]

export const PLAN_FEATURES = [
    'Agendamento online ilimitado',
    'Página pública com o nome da sua barbearia',
    'Cadastro de clientes e lembretes de retorno',
    'Financeiro com pagamentos, despesas e estornos',
    'Produtos, estoque e vendas (opcional)',
    'Funciona no celular, tablet e computador'
]

export const FAQ_ITEMS = [
    {
        question: 'Meu cliente precisa baixar algum aplicativo?',
        answer: 'Não. Ele abre o link da sua barbearia no navegador do celular, escolhe o serviço e o horário e pronto.'
    },
    {
        question: 'Como meus clientes encontram a minha página?',
        answer: 'Depois de criar a conta, você recebe um link próprio da barbearia. É só colocar na bio do Instagram e mandar no WhatsApp.'
    },
    {
        question: 'Quanto custa e como eu pago?',
        answer: 'Depois dos 30 dias grátis, você escolhe como pagar: R$ 35 por mês, R$ 175 por semestre ou R$ 315 por ano, por PIX ou cartão de crédito. Tudo incluído em qualquer plano. Não tem fidelidade: você cancela quando quiser pelo painel.'
    },
    {
        question: 'Como funciona o teste grátis?',
        answer: 'Toda barbearia nova usa o NAVAL completo por 30 dias, sem cadastrar cartão. Avisamos por e-mail nos 3 últimos dias. Quando o teste acaba, nada é cobrado sozinho: para continuar, você mesmo assina. Se assinar antes, a primeira cobrança fica para o último dia do teste.'
    },
    {
        question: 'Consigo usar tudo pelo celular?',
        answer: 'Sim. O painel foi feito para ser usado no celular entre um corte e outro, e também funciona no computador.'
    },
    {
        question: 'Preciso vender produtos para usar o NAVAL?',
        answer: 'Não. O controle de produtos e estoque é opcional e você liga só se vender pomadas, óleos e afins.'
    },
    {
        question: 'Os dados da minha barbearia ficam protegidos?',
        answer: 'Sim. Cada barbearia só enxerga os próprios dados, e o acesso ao painel é feito com login e senha.'
    }
]

// Interactive booking demo (local state only, never calls the API).
export const DEMO_SHOP_NAME = 'Barbearia do Zé'

export const DEMO_SERVICES = [
    { id: 'degrade', name: 'Corte degradê', duration: '40 min', price: 'R$ 35,00' },
    { id: 'barba', name: 'Barba completa', duration: '30 min', price: 'R$ 25,00' },
    { id: 'combo', name: 'Corte + barba', duration: '1h 10min', price: 'R$ 55,00' }
]

export const DEMO_DAYS = [
    { id: 'qua', short: 'Qua', long: 'Quarta-feira' },
    { id: 'qui', short: 'Qui', long: 'Quinta-feira' },
    { id: 'sex', short: 'Sex', long: 'Sexta-feira' },
    { id: 'sab', short: 'Sáb', long: 'Sábado' }
]

export const DEMO_SLOTS = ['09:00', '09:40', '10:20', '11:00', '14:00', '14:40', '15:20', '16:00']

// Slots already booked on each day, so the demo shows that taken times can't be chosen.
export const DEMO_TAKEN_SLOTS = {
    qua: ['09:40', '14:00'],
    qui: ['09:00', '11:00', '15:20'],
    sex: ['10:20', '14:40', '16:00'],
    sab: ['09:00', '09:40', '10:20', '14:00']
}
