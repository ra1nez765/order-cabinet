import { ORDER_KEYS, ORDERS, type OrderKey } from '../data/orders';
import { STAGE_INFO } from '../domain/stages';
import { STAGES, type Stage } from '../domain/types';

interface Props {
  stage: Stage;
  order: OrderKey;
  onChange: (change: { stage?: Stage; order?: OrderKey }) => void;
}

/** Панель для проверяющего. В настоящем кабинете её нет. */
export function DemoBar({ stage, order, onChange }: Props) {
  return (
    <aside className="demo" aria-label="Демонстрация состояний">
      <span className="demo-title">Демо: состояние заявки</span>
      <div className="demo-buttons">
        {STAGES.map((item) => (
          <button key={item} type="button" aria-pressed={item === stage} onClick={() => onChange({ stage: item })}>
            {STAGE_INFO[item].label}
          </button>
        ))}
      </div>
      <select
        className="demo-select demo-stage"
        aria-label="Состояние заявки"
        value={stage}
        onChange={(event) => onChange({ stage: event.target.value as Stage })}
      >
        {STAGES.map((item, index) => (
          <option key={item} value={item}>
            {index + 1}. {STAGE_INFO[item].label}
          </option>
        ))}
      </select>
      <label className="demo-order">
        <span>Заявка</span>
        <select className="demo-select" value={order} onChange={(event) => onChange({ order: event.target.value as OrderKey })}>
          {ORDER_KEYS.map((key) => (
            <option key={key} value={key}>
              {ORDERS[key].label}
            </option>
          ))}
        </select>
      </label>
    </aside>
  );
}
