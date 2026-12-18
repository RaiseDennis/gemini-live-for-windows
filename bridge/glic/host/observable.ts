// The observables Glic's host API hands out: Glic subscribes to each and expects the current value
// at once, then every change.
import { z } from "@gemini-live/protocol/zod";
import { VOID_METHOD_SCHEMA } from "@gemini-live/protocol/zod-guard";

type Subscriber<T> = (value: T) => void;
interface Subscription {
  unsubscribe(): void;
}
interface Observable<T> {
  subscribe(change: Subscriber<T>): Subscription;
}

/** Calls a subscriber, isolating us from its errors. */
export function notify<T>({ subscriber, value }: { subscriber: (value: T) => unknown; value: T }) {
  try {
    subscriber(value);
  } catch {
    // A subscriber's error is its own.
  }
}

/** An observable that never changes. */
export function observable<T>(value: T) {
  return {
    subscribe(change: Subscriber<T>) {
      notify({
        subscriber: change,
        value
      });
      return { unsubscribe() {} };
    }
  } satisfies Observable<T>;
}

/** An observable with a current value that `set` changes, telling every subscriber. */
export interface SettableObservable<T> extends Observable<T> {
  get(): T;
  set(next: T): void;
}

/**
 * A {@link SettableObservable}'s shape, for checking one an earlier bridge made. Use it in a guard
 * only: parsing wraps the methods, which would cut them off from the value and subscribers they share.
 */
export function settableObservableSchema<ValueSchema extends z.ZodType>(valueSchema: ValueSchema) {
  return z.looseObject({
    get: z.function({
      input: [],
      output: valueSchema
    }),
    set: z.function({
      input: [valueSchema],
      output: z.void()
    }),
    subscribe: z.function({
      input: [
        z.function({
          input: [valueSchema],
          output: z.void()
        })
      ],
      output: z.looseObject({ unsubscribe: VOID_METHOD_SCHEMA })
    })
  });
}

export function settableObservable<T>(initial: T) {
  let value = initial;
  const subscribers: Subscriber<T>[] = [];
  return {
    get: () => value,
    set(next: T) {
      value = next;
      for (const subscriber of subscribers) {
        notify({
          subscriber,
          value: next
        });
      }
    },
    subscribe(change: Subscriber<T>) {
      subscribers.push(change);
      notify({
        subscriber: change,
        value
      });
      return {
        unsubscribe() {
          const index = subscribers.indexOf(change);
          if (index >= 0) {
            subscribers.splice(index, 1);
          }
        }
      };
    }
  };
}
