import Link from "next/link"
import { Check, ChevronDown } from "lucide-react"
import { FREE_PLAN_RULES } from "@/lib/stripe-products"

const STEPS = [
  {
    title: "Conte o que precisa",
    text: "Descreva o serviço em uma conversa rápida ou no formulário. Diga onde é e, se quiser, mande fotos.",
  },
  {
    title: "Receba propostas",
    text: "Profissionais da sua região, ou que atendem online, demonstram interesse e conversam com você pelo chat.",
  },
  {
    title: "Combine e avalie",
    text: "Escolha a proposta que preferir, combine o serviço direto com o profissional e avalie ao final.",
  },
]

const FOR_CLIENTS = [
  "Pedir serviço e receber propostas é grátis",
  "Veja perfil e avaliações antes de escolher",
  "Seu telefone e e-mail não ficam públicos",
  "Serviços em casa ou online",
]

const FOR_PROFESSIONALS = [
  "Pedidos de clientes perto de você",
  "Aviso no celular quando surge um pedido",
  `${FREE_PLAN_RULES.totalProposals} propostas grátis para começar`,
  "Monte seu perfil com avaliações reais",
]

const FAQ = [
  {
    q: "O Freejob cobra do cliente?",
    a: "Não. Publicar um pedido, conversar com profissionais e receber propostas é grátis para quem contrata.",
  },
  {
    q: "Como eu pago o profissional?",
    a: "O valor é combinado na proposta e pago diretamente ao profissional, da forma que vocês acertarem.",
  },
  {
    q: "Quanto custa para o profissional?",
    a: `Você começa com ${FREE_PLAN_RULES.totalProposals} propostas grátis. Depois, pode assinar um plano mensal para atender mais serviços ao mesmo tempo.`,
  },
  {
    q: "Meu telefone e e-mail ficam visíveis?",
    a: "Não. Cliente e profissional conversam pelo chat do Freejob, e esses dados não aparecem no perfil público.",
  },
  {
    q: "Dá para contratar serviços online?",
    a: "Sim. Ao pedir, marque que o serviço pode ser feito a distância, e profissionais de qualquer lugar podem responder.",
  },
  {
    q: "Como escolho um bom profissional?",
    a: "Veja o perfil, as habilidades e as avaliações de outros clientes, e tire suas dúvidas no chat antes de aceitar a proposta.",
  },
]

const faqJsonLd = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: FAQ.map((item) => ({
    "@type": "Question",
    name: item.q,
    acceptedAnswer: { "@type": "Answer", text: item.a },
  })),
}

/** Plain, crawlable content about the product; rendered on the server for visitors and search engines. */
export function HomeInfoSections() {
  return (
    <div className="border-t border-border bg-background text-foreground">
      <div className="mx-auto flex max-w-5xl flex-col gap-16 px-4 py-16 sm:px-6 lg:px-8 lg:py-20">
        <section aria-labelledby="como-funciona" className="flex flex-col gap-8">
          <div className="flex flex-col gap-2">
            <h2 id="como-funciona" className="text-balance text-2xl font-extrabold sm:text-3xl">
              Como funciona
            </h2>
            <p className="max-w-2xl text-pretty leading-relaxed text-muted-foreground">
              Do pedido ao serviço feito em três passos, sem cadastro longo.
            </p>
          </div>
          <ol className="grid gap-6 md:grid-cols-3">
            {STEPS.map((step, index) => (
              <li key={step.title} className="flex flex-col gap-3 rounded-xl border border-border bg-card p-5">
                <span
                  aria-hidden="true"
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[#3B73EE] text-sm font-bold text-white"
                >
                  {index + 1}
                </span>
                <h3 className="text-lg font-semibold">{step.title}</h3>
                <p className="text-sm leading-relaxed text-muted-foreground">{step.text}</p>
              </li>
            ))}
          </ol>
        </section>

        <div className="grid gap-6 md:grid-cols-2">
          <AudienceSection
            id="para-clientes"
            title="Para quem precisa de um serviço"
            items={FOR_CLIENTS}
            cta={{ href: "#inicio", label: "Pedir um serviço" }}
          />
          <AudienceSection
            id="para-profissionais"
            title="Para profissionais"
            items={FOR_PROFESSIONALS}
            cta={{ href: "/planos", label: "Ver planos" }}
          />
        </div>

        <section aria-labelledby="perguntas-frequentes" className="flex flex-col gap-6">
          <h2 id="perguntas-frequentes" className="text-balance text-2xl font-extrabold sm:text-3xl">
            Perguntas frequentes
          </h2>
          <div className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
            {FAQ.map((item) => (
              <details key={item.q} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B73EE] [&::-webkit-details-marker]:hidden">
                  {item.q}
                  <ChevronDown
                    className="h-5 w-5 flex-shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <p className="pt-3 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
              </details>
            ))}
          </div>
        </section>
      </div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />
    </div>
  )
}

function AudienceSection({
  id,
  title,
  items,
  cta,
}: {
  id: string
  title: string
  items: string[]
  cta: { href: string; label: string }
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-5 rounded-xl border border-border bg-card p-6">
      <h2 id={id} className="text-balance text-xl font-bold">
        {title}
      </h2>
      <ul className="flex flex-col gap-3">
        {items.map((item) => (
          <li key={item} className="flex items-start gap-3 text-sm leading-relaxed">
            <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#3B73EE]" aria-hidden="true" />
            <span>{item}</span>
          </li>
        ))}
      </ul>
      <Link
        href={cta.href}
        className="mt-auto w-fit rounded-md border border-border px-4 py-2 text-sm font-semibold hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3B73EE]"
      >
        {cta.label}
      </Link>
    </section>
  )
}
