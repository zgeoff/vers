export interface FightUnit {
  readonly id: string;
  readonly name: string;
  readonly level: number;
  readonly life: number;
  readonly maxLife: number;
  readonly isAlive: boolean;
  readonly attackSpeed: number;
  readonly lastAttackTime: number;
}
