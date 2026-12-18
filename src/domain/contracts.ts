import type { Contract, Pay, Person } from '../types.ts';
import { datePart } from './dates.ts';

export function contractOn(person: Person, day: string): Contract | undefined {
  const target = datePart(day);
  return person.contracts.find((contract) => {
    if (contract.from > target) return false;
    if (contract.to && contract.to < target) return false;
    return true;
  });
}

export function currentContract(person: Person, now: string): Contract | undefined {
  return contractOn(person, now) ?? person.contracts.at(-1);
}

export function describePay(pay: Pay): string {
  if (pay.type === 'hourly') return `Hourly · $${pay.rate}/h`;
  if (pay.type === 'per-shift') return `Per shift · $${pay.amount}`;
  return `Salary · $${pay.monthly.toLocaleString('en-US')}/month`;
}
