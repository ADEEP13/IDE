import { confirmBox } from './dialogs';

/** Asks before replacing existing files. Resolves true when there is nothing to replace. */
export function confirmOverwrite(names: string[], where: string): Promise<boolean> {
  if (!names.length) return Promise.resolve(true);
  return confirmBox(`Replace ${names.length === 1 ? 'this file' : 'these files'} ${where}? ${names.join(', ')}`, 'Replace');
}
