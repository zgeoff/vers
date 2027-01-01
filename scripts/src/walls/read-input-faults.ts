import { SignatureKind, TypeFlags } from 'typescript/unstable/async';
import type { Checker, Type } from 'typescript/unstable/async';
import type { PublicType } from './types';

export async function readInputFaults(checker: Checker, all: Array<PublicType>) {
  const forbidden = all.filter((entry) =>
    /\/(?:Item|Affix|AvatarCore|SettledState|OpenedAvatar|SavedAvatar|SavedFile|SavedPlay)$/u.test(
      entry.path,
    ),
  );

  const faults: Array<string> = [];
  const entry = all.find((value) => value.path === buildPath('chain', 'Entry'))?.type;
  const feature = all.find((value) => value.path === buildPath('feature', 'FeatureCall'))?.type;
  const json = all.find((value) => value.path.endsWith('/Json'))?.type;

  const seen = new Set<number>();

  const visit = async (type: Type, path: string): Promise<void> => {
    if (type.id === json?.id || type.flags & (TypeFlags.Any | TypeFlags.Unknown)) {
      faults.push(path);

      return;
    }

    if (seen.has(type.id)) {
      return;
    }

    seen.add(type.id);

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

    const signed = entry ? await checker.isTypeAssignableTo(type, entry) : false;

    // both ways, so a call with one more field is no feature call
    const fits = feature ? await checker.isTypeAssignableTo(type, feature) : false;
    const holds = feature ? await checker.isTypeAssignableTo(feature, type) : false;
    const called = fits && holds;

    const values = await checker.getTypeOfSymbol(fields);

    for (const [index, field] of fields.entries()) {
      if (
        (signed && ['stated', 'body'].includes(field.name)) ||
        (called && field.name === 'input')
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

  const readInputType = async (procedure: Type) => {
    const schema = await readField(checker, procedure, ['__TInputSchema', 'type']);

    const own = schema ? await checker.getPropertyOfType(schema, '_input') : undefined;
    const types = schema ? await readField(checker, schema, ['~standard', 'types']) : undefined;
    const input = types ? await checker.getPropertyOfType(types, 'input') : undefined;
    const found = own ?? input;

    return found ? checker.getTypeOfSymbol(found) : undefined;
  };

  const readRouter = async (router: Type, routerPath: string, top = true): Promise<void> => {
    for (const call of await checker.getPropertiesOfType(router)) {
      const value = await checker.getTypeOfSymbol(call);

      if (!value) {
        continue;
      }

      const path = `${routerPath}.${call.name}`;

      const procedure = await readField(checker, value, ['~orpc']);

      if (!procedure) {
        // no page can call the group of calls that services make to each other
        if (!top || call.name !== 'services') {
          await readRouter(value, path, false);
        }

        continue;
      }

      const input = await readInputType(procedure);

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
