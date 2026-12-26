import type { IconName } from '$lib/icons';
import type { Visibility } from '$lib/types';

/** How a sharing mode is drawn wherever it is only named, not chosen. */
export const VISIBILITY_ICON: Record<Visibility, IconName> = {
	private: 'lock',
	'link-read': 'link',
	'link-write': 'link',
	public: 'globe'
};

export const VISIBILITY_SHORT: Record<Visibility, string> = {
	private: 'Private',
	'link-read': 'Link',
	'link-write': 'Link',
	public: 'Public'
};
