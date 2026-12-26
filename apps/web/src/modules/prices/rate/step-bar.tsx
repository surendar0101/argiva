import styles from './rate.module.css';

/** 1 Rate, 2 Check, 3 Publish (a Manager's: Send). The third is the confirm sheet. */
export function StepBar({ current, last, onStep }: { current: 1 | 2 | 3; last: string; onStep: (step: 1 | 2) => void }) {
  return (
    <nav aria-label="Steps">
      <ol className={styles.steps}>
        {['Rate', 'Check', last].map((name, at) => {
          const step = at + 1;
          const content = `${step} ${name}`;
          return (
            <li key={name} aria-current={step === current ? 'step' : undefined}>
              {step < 3 && step !== current ? (
                <button type="button" className={styles.step} onClick={() => onStep(step as 1 | 2)}>
                  {content}
                </button>
              ) : (
                <span className={styles.step}>{content}</span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
