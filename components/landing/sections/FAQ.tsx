import { Container, Section, SectionHeading } from "./ui";
import { Reveal } from "./Reveal";
import { FaqRow } from "./FaqRow";

const faqs = [
  { q: "What do I need?", a: "An invitation from a friend, and a phone with Face ID." },
  {
    q: "Does Maya need Pennywise too?",
    a: "Yes. You send her a link, and she opens an account with her face.",
  },
  {
    q: "What if Pennywise gets it wrong?",
    a: "Pennywise says it back first. Nothing moves until you say yes.",
  },
  {
    q: "What if someone gets my phone?",
    a: "They can only send up to your daily limit. Above it, Pennywise asks for Face ID.",
  },
  {
    q: "Who can see what I send?",
    a: "Your name and your notes stay here. The amount goes on a public record, under a number, and whoever you pay can see that number.",
  },
  { q: "Can I use it today?", a: "By invitation. It can't touch your bank yet." },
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
