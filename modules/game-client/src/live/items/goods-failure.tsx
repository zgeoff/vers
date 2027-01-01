interface GoodsFailureProps {
  // whether the page still shows a list from before
  readonly hasList: boolean;
}

export function GoodsFailure(props: Readonly<GoodsFailureProps>) {
  return (
    <output>
      {props.hasList
        ? 'The game could not be reached, so this list may be out of date.'
        : 'The game could not be reached, so only what this device keeps ready is here.'}
    </output>
  );
}
