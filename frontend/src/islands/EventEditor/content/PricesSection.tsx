import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { DatePicker } from "@/components/ui/DatePicker";
import { Field } from "@/components/ui/Field";
import { IconButton } from "@/components/ui/IconButton";
import { NumberStepper } from "@/components/ui/NumberStepper";
import { Switch } from "@/components/ui/Switch";
import { TextInput } from "@/components/ui/TextInput";
import type { PaymentItem, Price } from "@/types/eventEditor";
import { useId, useState } from "react";
import { RestrictionsEditor } from "./RestrictionsEditor";
import { frenchAmount, priceText, toAmount } from "./amount";
import {
  CopyFromEvent,
  Errors,
  type EventContent,
  type SectionProps,
  useFocusRequest,
} from "./common";
import { daysBetween, toDate, toLocalDate } from "./dates";
import { copyPrices, newPrice } from "./prices";
import { searchActivityIds } from "./searchActivities";
import { restrictionsText } from "./text";

function uses(price: Price): string {
  if (price.maxUses) {
    return `${price.useCount} sur ${price.maxUses} utilisés`;
  }
  return price.useCount ? paymentCount(price.useCount) : "";
}

function paymentCount(count: number): string {
  return `${count} paiement${count > 1 ? "s" : ""}`;
}

interface PriceEditorProps extends Pick<SectionProps, "draft" | "props"> {
  id: string;
  price: Price;
  onChange: (price: Price) => void;
  onClose: () => void;
  onDelete: () => void;
}

function PriceEditor({ id, price, onChange, onClose, onDelete, draft, props }: PriceEditorProps) {
  const [reserved, setReserved] = useState(price.restrictions.length > 0);
  const set = (patch: Partial<Price>) => onChange({ ...price, ...patch });
  const date = (key: "startDate" | "endDate", label: string, help: string) => (
    <Field id={`${id}-${key}`} label={label} help={price[key] ? undefined : help}>
      <DatePicker
        value={toDate(price[key])}
        onChange={(value) => set({ [key]: value ? toLocalDate(value) : null })}
      />
    </Field>
  );
  return (
    <div className="ec-box ec-box--open ec-stack">
      <div className="ec-grid">
        <Field id={`${id}-title`} label="Nom du tarif">
          <TextInput
            value={price.title}
            onChange={(title) => set({ title })}
            maxLength={256}
            placeholder="Ex. : Adulte"
          />
        </Field>
        <Field id={`${id}-amount`} label="Prix (€)">
          <TextInput
            value={frenchAmount(price.amount)}
            onChange={(amount) => set({ amount: toAmount(amount) })}
            inputMode="decimal"
          />
        </Field>
        <Field id={`${id}-max`} label="Nombre d'utilisations" help="0 : illimité">
          <NumberStepper
            value={price.maxUses ?? 0}
            onChange={(max) => set({ maxUses: max || null })}
          />
        </Field>
      </div>
      <div className="ec-grid">
        {date("startDate", "Valable à partir du", "Vide : tout de suite")}
        {date("endDate", "Valable jusqu'au", "Vide : sans limite")}
      </div>
      <Switch checked={price.enabled} onChange={(enabled) => set({ enabled })}>
        Tarif actif
      </Switch>
      <button
        type="button"
        className="ec-disclosure"
        aria-expanded={reserved}
        onClick={() => setReserved(!reserved)}
      >
        <span
          className={reserved ? "pi pi-chevron-down" : "pi pi-chevron-right"}
          aria-hidden="true"
        />
        Réserver ce tarif à certains adhérents
      </button>
      {reserved && (
        <RestrictionsEditor
          forPrice
          conditions={price.restrictions}
          onChange={(restrictions) => set({ restrictions })}
          options={props.options}
          eventSearchUrl={props.urls.eventSearch}
          eventId={props.eventId}
          draft={draft}
        />
      )}
      {price.useCount > 0 && (
        <p className="ec-help">
          {paymentCount(price.useCount)} avec ce tarif : on peut le désactiver, pas le supprimer.
        </p>
      )}
      <div className="ec-actions">
        <Button variant="secondary" icon={<i className="pi pi-check" />} onClick={onClose}>
          Terminé
        </Button>
        {price.useCount === 0 && (
          <Button variant="danger" icon={<i className="pi pi-trash" />} onClick={onDelete}>
            Supprimer le tarif
          </Button>
        )}
      </div>
    </div>
  );
}

export default function PricesSection({ draft, onChange, props, showMissing }: SectionProps) {
  const id = useId();
  const focus = useFocusRequest();
  /** "item.price" of the price being edited. */
  const [open, setOpen] = useState("");
  const [copying, setCopying] = useState(false);
  const { items } = draft;

  const setItems = (next: PaymentItem[]) => onChange({ items: next });
  const setItem = (i: number, item: PaymentItem) =>
    setItems(items.map((other, n) => (n === i ? item : other)));

  const addItem = () => {
    const title = items.length ? "" : "Participation aux frais";
    setItems([...items, { id: null, title, prices: [newPrice("Tarif unique")] }]);
    setOpen(`${items.length}.0`);
    focus(`${id}-item-${items.length}`);
  };

  const addPrice = (i: number) => {
    const n = items[i].prices.length;
    setItem(i, { ...items[i], prices: [...items[i].prices, newPrice("")] });
    setOpen(`${i}.${n}`);
    focus(`${id}-price-${i}-${n}-title`);
  };

  const deletePrice = (i: number, j: number) => {
    const prices = items[i].prices.filter((_, n) => n !== j);
    setOpen("");
    if (prices.length) {
      focus(`${id}-add-${i}`);
      setItem(i, { ...items[i], prices });
    } else {
      focus(`${id}-add-item`);
      setItems(items.filter((_, n) => n !== i));
    }
  };

  const copy = (content: EventContent, replace: boolean) => {
    if (content.items.length === 0) {
      return "Cette sortie ne possède pas de tarif.";
    }
    const days = draft.start ? daysBetween(content.start, draft.start) : 0;
    setItems(copyPrices(items, content.items, replace, days));
    setOpen("");
    return "Tarifs copiés.";
  };

  return (
    <div className="ec-stack">
      {items.map((item, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: new objects have no id, fields are controlled
        <div key={i} className="ec-box ec-stack">
          <div className="ec-row">
            <Field id={`${id}-item-${i}`} label="Objet du paiement">
              <TextInput
                value={item.title}
                onChange={(title) => setItem(i, { ...item, title })}
                maxLength={256}
                placeholder="Ex. : Nuitée en refuge"
              />
            </Field>
            <IconButton
              icon="pi pi-trash"
              label={`Supprimer l'objet ${item.title}`}
              disabled={item.prices.some((price) => price.useCount > 0)}
              onClick={() => {
                focus(`${id}-add-item`);
                setOpen("");
                setItems(items.filter((_, n) => n !== i));
              }}
            />
          </div>
          {item.prices.map((price, j) => {
            const key = `${i}.${j}`;
            const priceId = `${id}-price-${i}-${j}`;
            if (open === key) {
              return (
                <PriceEditor
                  key={key}
                  id={priceId}
                  price={price}
                  draft={draft}
                  props={props}
                  onChange={(next) =>
                    setItem(i, {
                      ...item,
                      prices: item.prices.map((other, n) => (n === j ? next : other)),
                    })
                  }
                  onClose={() => {
                    setOpen("");
                    focus(`${priceId}-edit`);
                  }}
                  onDelete={() => deletePrice(i, j)}
                />
              );
            }
            const details = [
              price.restrictions.length
                ? restrictionsText(price.restrictions, props.options)
                : "Ouvert à tous",
              uses(price),
            ];
            return (
              <div key={key} className="ec-line">
                <div className="ec-grow">
                  <strong>{price.title || "Tarif sans nom"}</strong>{" "}
                  {!price.enabled && <Badge variant="neutral">Désactivé</Badge>}
                  <div className="ec-help">{details.filter(Boolean).join(" · ")}</div>
                </div>
                <strong className="ec-amount">{priceText(price.amount)} €</strong>
                <IconButton
                  id={`${priceId}-edit`}
                  icon="pi pi-pencil"
                  label={`Modifier le tarif ${price.title}`}
                  aria-expanded={false}
                  onClick={() => {
                    setOpen(key);
                    focus(`${priceId}-title`);
                  }}
                />
              </div>
            );
          })}
          <div>
            <Button
              id={`${id}-add-${i}`}
              variant="text"
              icon={<i className="pi pi-plus" />}
              onClick={() => addPrice(i)}
            >
              Ajouter un tarif
            </Button>
          </div>
        </div>
      ))}
      <p className="ec-help">
        {items.length
          ? "Pour chaque objet, l'adhérent paie le tarif le moins cher auquel il a droit."
          : "La sortie est gratuite. Ajoutez un objet de paiement pour la rendre payante : participation aux frais, nuitée, transport…"}
      </p>
      <Errors section="prices" draft={draft} options={props.options} showMissing={showMissing} />
      <div className="ec-actions">
        <Button
          id={`${id}-add-item`}
          variant="secondary"
          icon={<i className="pi pi-plus" />}
          onClick={addItem}
        >
          Ajouter un objet
        </Button>
        <Button
          variant="text"
          icon={<i className="pi pi-copy" />}
          aria-expanded={copying}
          onClick={() => setCopying(!copying)}
        >
          Copier d'une autre sortie
        </Button>
      </div>
      {copying && (
        <CopyFromEvent
          activityIds={searchActivityIds(draft)}
          urls={props.urls}
          eventId={props.eventId}
          replaceLabel="Remplacer les tarifs actuels"
          onCopy={copy}
        />
      )}
    </div>
  );
}
