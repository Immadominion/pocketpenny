import { Container, Section, SectionHeading } from "./ui";
import { Reveal } from "./Reveal";
import { FaqRow } from "./FaqRow";

const faqs = [
  { q: "What do I need?", a: "A chat app, and Penny saved in it." },
  {
    q: "Does Maya need Penny too?",
    a: "She says hi to Penny once, in her own chat app. After that, money lands there.",
  },
  {
    q: "What if Penny gets it wrong?",
    a: "Penny says it back first. Nothing moves until you say yes.",
  },
  {
    q: "What if someone gets my phone?",
    a: "They can only send up to your daily limit. Above it, Penny asks for Face ID.",
  },
  { q: "Can I use it today?", a: "Yes, with test money. It can't touch your bank yet." },
];

export default function FAQ() {
  return (
    <Section id="faq" full className="bg-white">
      <Container>
        <Reveal>
          <SectionHeading center title="Questions, answered." />
        </Reveal>
        <Reveal delay={90}>
          <div className="mx-auto mt-12 max-w-3xl border-t border-ink/10">
            {faqs.map((f) => (
              <FaqRow key={f.q} q={f.q} a={f.a} />
            ))}
          </div>
        </Reveal>
      </Container>
    </Section>
  );
}
