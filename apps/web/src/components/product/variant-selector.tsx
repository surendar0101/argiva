import { canAdd, chooseLabel, type ShopOption } from '@argiva/domain';
import { formatInr, formatWeight } from '@argiva/ui';
import styles from './variant-selector.module.css';

interface VariantSelectorProps {
  options: readonly ShopOption[];
  /** The chosen option's id; null while the shopper has not chosen. */
  selectedId: string | null;
  onChange: (optionId: string) => void;
}

/** Sizes (or single pieces) as a radio group. One option, or none, means there is nothing to choose. */
export function VariantSelector({ options, selectedId, onChange }: VariantSelectorProps) {
  if (options.length < 2) {
    return null;
  }

  return (
    <fieldset className={styles.selector}>
      <legend>{chooseLabel(options)}</legend>
      <div className={styles.options}>
        {options.map((option) => {
          const selected = option.id === selectedId;
          const unavailable = !canAdd(option);
          return (
            <label
              key={option.id}
              className={styles.option}
              data-selected={selected}
              data-unavailable={unavailable || undefined}
              htmlFor={`option-${option.id}`}
            >
              <input
                id={`option-${option.id}`}
                type="radio"
                name="product-option"
                value={option.id}
                checked={selected}
                disabled={unavailable}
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
