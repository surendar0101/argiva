import { formatInr, formatWeight } from '@argiva/ui';
import type { ShopOption } from '@argiva/domain';
import styles from './variant-selector.module.css';

interface VariantSelectorProps {
  options: readonly ShopOption[];
  selectedId: string;
  onChange: (optionId: string) => void;
}

export function VariantSelector({ options, selectedId, onChange }: VariantSelectorProps) {
  if (options.length === 0) {
    return null;
  }

  return (
    <fieldset className={styles.selector}>
      <legend>Choose a size</legend>
      <div className={styles.options}>
        {options.map((option) => {
          const selected = option.id === selectedId;
          return (
            <label
              key={option.id}
              className={styles.option}
              data-selected={selected}
              htmlFor={`option-${option.id}`}
            >
              <input
                id={`option-${option.id}`}
                type="radio"
                name="product-option"
                value={option.id}
                checked={selected}
                onChange={() => onChange(option.id)}
              />
              <span className={styles.description}>
                <span className={styles.name}>{option.label}</span>
                {option.weightCentigrams !== null && (
                  <span className={styles.facts}>{formatWeight(option.weightCentigrams / 100)}</span>
                )}
                {option.maxQuantity === 0 && <span className={styles.availability}>Sold out</span>}
              </span>
              <span className={styles.price}>
                {option.pricePaise === null ? 'Price unavailable' : formatInr(option.pricePaise)}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
