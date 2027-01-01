import { useEffect } from 'react';
import { findMapNode, setSelectedNode, useSelectableNodeIDs, useUserSeed } from '../map';

interface ExploreNodeFocusProps {
  readonly nodeID: string;
}

export function ExploreNodeFocus(props: ExploreNodeFocusProps) {
  const nodeID = props.nodeID;
  const userSeed = useUserSeed();
  const isSelectable = useSelectableNodeIDs().has(nodeID);

  useEffect(() => {
    const node = isSelectable && userSeed !== null ? findMapNode(userSeed, nodeID) : undefined;

    if (node !== undefined) {
      setSelectedNode(node);
    }
  }, [isSelectable, nodeID, userSeed]);

  return null;
}
