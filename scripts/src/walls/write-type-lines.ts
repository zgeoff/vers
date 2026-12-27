import invariant from 'tiny-invariant';
import { SignatureKind, SymbolFlags, TypeFlags } from 'typescript/unstable/async';
import type { Type } from 'typescript/unstable/async';
import type { Surface } from './types';

export async function writeTypeLines(
  surface: Surface,
  type: Type,
  path: string,
  depth = 0,
): Promise<void> {
  const checker = surface.checker;
  const lines = surface.lines;
  const name = surface.names.get(type.id);

  if (type.flags & TypeFlags.Any) {
    throw new Error(`check 3: replace any at ${path}`);
  }

  if (depth > 12) {
    throw new Error(`check 3: export a name for ${path}`);
  }

  if (name !== undefined && depth > 0) {
    lines[path] = name;

    return;
  }

  if (type.isUnionType()) {
    const literals: Array<string> = [];
    let index = 0;

    for (const arm of await type.getTypes()) {
      if (path.endsWith('?') && arm.flags & TypeFlags.Undefined) {
        continue;
      }

      if (arm.isObjectType() || arm.isIntersectionType()) {
        const kind = await checker.getPropertyOfType(arm, 'kind');

        const tag = kind ? await checker.getTypeOfSymbol(kind) : undefined;

        const suffix =
          tag !== undefined && tag.isStringLiteralType() ? `[${tag.value}]` : `|${index++}`;

        await writeTypeLines(surface, arm, path + suffix, depth + 1);
      } else {
        const literal = await checker.typeToString(arm);

        literals.push(literal);
      }
    }

    if (literals.length > 0) {
      lines[path] = literals.toSorted().join(' | ');
    }

    return;
  }

  if (type.isIntersectionType()) {
    const parts = await type.getTypes();

    if (parts.some((part) => !part.isObjectType() && !part.isIntersectionType())) {
      lines[path] = await checker.typeToString(type);

      return;
    }
  }

  if (!type.isObjectType() && !type.isIntersectionType()) {
    lines[path] = await checker.typeToString(type);

    return;
  }

  const symbol = await type.getSymbol();

  if (type.isTypeReference()) {
    const args = await checker.getTypeArguments(type);
    const array = await checker.isArrayType(type);
    const tuple = await checker.isTupleType(type);

    if (symbol?.name === 'Promise' || array || tuple) {
      for (const [index, element] of args.entries()) {
        const suffix = args.length === 1 ? '[]' : `[${index}]`;

        await writeTypeLines(
          surface,
          element,
          path + (symbol?.name === 'Promise' ? '~' : suffix),
          depth + 1,
        );
      }

      return;
    }
  }

  if (
    symbol !== undefined &&
    symbol.declarations.some((declaration) => declaration.path.includes('/node_modules/')) &&
    !['Object', '__type'].includes(symbol.name)
  ) {
    lines[path] = await checker.typeToString(type);

    return;
  }

  const kind = path.endsWith('.constructor') ? SignatureKind.Construct : SignatureKind.Call;

  const signatures = await checker.getSignaturesOfType(type, kind);

  for (const [position, signature] of signatures.entries()) {
    const base = position === 0 ? path : `${path}|${position}`;

    const parameters = await signature.getParameters();

    for (const [index] of parameters.entries()) {
      const parameter = await checker.getParameterType(signature, index);

      invariant(parameter);

      await writeTypeLines(surface, parameter, `${base}(${index})`, depth + 1);
    }

    const result = await checker.getReturnTypeOfSignature(signature);

    invariant(result);

    await writeTypeLines(surface, result, `${base}()`, depth + 1);
  }

  const properties = await checker.getPropertiesOfType(type);
  const types = await checker.getTypeOfSymbol(properties);

  for (const [index, field] of properties.entries()) {
    // An exported class owns its constructor and statics, not the runtime's Error helpers.
    if (
      path.endsWith('.constructor') &&
      (field.name === 'prototype' ||
        field.declarations.every((declaration) => declaration.path.includes('/node_modules/')))
    ) {
      continue;
    }

    const value = types[index];

    invariant(value, `Cannot read ${path}.${field.name}`);

    const maybe = Boolean(field.flags & SymbolFlags.Optional);

    await writeTypeLines(surface, value, `${path}.${field.name}${maybe ? '?' : ''}`, depth + 1);
  }

  const indexes = await checker.getIndexInfosOfType(type);

  for (const entry of indexes) {
    await writeTypeLines(
      surface,
      entry.valueType,
      `${path}[${await checker.typeToString(entry.keyType)}]`,
      depth + 1,
    );
  }

  if (properties.length === 0 && indexes.length === 0 && signatures.length === 0) {
    lines[path] = await checker.typeToString(type);
  }
}
