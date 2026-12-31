import { SignatureKind, TypeFlags } from 'typescript/unstable/async';
import type { Checker, Type } from 'typescript/unstable/async';
import type { PublicType } from './types';

export async function readInputFaults(checker: Checker, all: Array<PublicType>) {
  const forbidden = all.filter((entry) =>
    /\/(?:Item|Affix|AvatarCore|SettledState|OpenedAvatar|SavedAvatar|SavedFile)$/u.test(
      entry.path,
    ),
  );

  const faults: Array<string> = [];
  const entry = all.find((value) => value.path === buildPath('chain', 'Entry'))?.type;
  const feature = all.find((value) => value.path === buildPath('feature', 'FeatureCall'))?.type;
  const json = all.find((value) => value.path.endsWith('/Json'))?.type;

  const seen = new Set<number>();

  const visit = async (type: Type, path: string): Promise<void> => {
    if (seen.has(type.id)) {
      return;
    }

    seen.add(type.id);

    if (type.id === json?.id || type.flags & (TypeFlags.Any | TypeFlags.Unknown)) {
      faults.push(path);

      return;
    }

    if (type.isUnionType()) {
      for (const arm of await type.getTypes()) {
        await visit(arm, path);
      }

      return;
    }

    if (!type.isObjectType() && !type.isIntersectionType()) {
      return;
    }

    const array = await checker.isArrayType(type);
    const tuple = await checker.isTupleType(type);

    if (type.isTypeReference() && (array || tuple)) {
      for (const element of await checker.getTypeArguments(type)) {
        await visit(element, `${path}[]`);
      }

      return;
    }

    const fields = await checker.getPropertiesOfType(type);

    for (const blocked of forbidden) {
      const matches = await checker.isTypeAssignableTo(type, blocked.type);

      if (matches) {
        faults.push(path);

        return;
      }
    }

    const values = await checker.getTypeOfSymbol(fields);

    for (const [index, field] of fields.entries()) {
      if (
        (type === entry && ['stated', 'body'].includes(field.name)) ||
        (type === feature && field.name === 'input')
      ) {
        continue;
      }

      const value = values[index];

      if (value) {
        await visit(value, `${path}.${field.name}`);
      }
    }

    for (const info of await checker.getIndexInfosOfType(type)) {
      await visit(info.valueType, `${path}[]`);
    }
  };

  const readBodies = async (body: Type, name: string) => {
    for (const signature of await checker.getSignaturesOfType(body, SignatureKind.Call)) {
      const result = await checker.getReturnTypeOfSignature(signature);

      if (result) {
        await visit(result, name);
      }
    }
  };

  const readParameters = async (value: Type, path: string) => {
    for (const signature of await checker.getSignaturesOfType(value, SignatureKind.Call)) {
      const parameters = await signature.getParameters();

      for (const [index, parameter] of parameters.entries()) {
        const input = await checker.getParameterType(signature, index);

        if (input) {
          await visit(input, `${path}.${parameter.name}`);
        }
      }
    }
  };

  const readRouter = async (router: Type, routerPath: string): Promise<void> => {
    for (const call of await checker.getPropertiesOfType(router)) {
      const value = await checker.getTypeOfSymbol(call);

      // no page can call the group of calls that services make to each other
      if (!value || call.name === 'services') {
        continue;
      }

      const path = `${routerPath}.${call.name}`;

      const procedure = await readField(checker, value, ['~orpc']);

      if (!procedure) {
        await readRouter(value, path);

        continue;
      }

      // a call that takes nothing has no schema
      const input = await readField(checker, procedure, ['__TInputSchema', 'type', '_input']);

      if (input) {
        await visit(input, path);
      }
    }
  };

  for (const root of all) {
    if (root.path === buildPath('rules', 'Entries')) {
      for (const rule of await checker.getPropertiesOfType(root.type)) {
        const value = await checker.getTypeOfSymbol(rule);

        if (!value) {
          continue;
        }

        const body = await readField(checker, value, ['parseBody']);

        if (body) {
          await readBodies(body, rule.name);
        }
      }
    }

    if (
      ![buildPath('play', 'PlayerCalls'), buildPath('feature', 'FeatureCalls')].includes(
        root.path,
      ) &&
      !root.path.endsWith('/contract')
    ) {
      continue;
    }

    if (root.path.endsWith('/contract')) {
      await readRouter(root.type, root.path);

      continue;
    }

    for (const call of await checker.getPropertiesOfType(root.type)) {
      const value = await checker.getTypeOfSymbol(call);

      if (value) {
        await readParameters(value, `${root.path}.${call.name}`);
      }
    }
  }

  return faults;
}

function buildPath(folder: string, name: string) {
  return `${folder}/${name}`;
}

async function readField(
  checker: Checker,
  type: Type,
  path: Array<string>,
): Promise<Type | undefined> {
  let value = type;

  for (const name of path) {
    const field = await checker.getPropertyOfType(value, name);

    const next = field ? await checker.getTypeOfSymbol(field) : undefined;

    if (!next) {
      return undefined;
    }

    const required = await checker.getNonNullableType(next);

    value = required ?? next;
  }

  return value;
}
