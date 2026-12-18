// Drop-in replacement for React Native's Alert that also works on web.
// react-native-web's Alert.alert does nothing, so on web we fall back to the
// browser's own alert/confirm dialogs. Native platforms use the real Alert.
import { Alert as NativeAlert, Platform } from 'react-native';

function webAlert(title, message, buttons) {
    const text = [title, message].filter(Boolean).join('\n\n');
    const list = buttons && buttons.length ? buttons : [{ text: 'OK' }];
    const cancel = list.find(b => b.style === 'cancel');
    const actions = list.filter(b => b.style !== 'cancel');

    if (actions.length === 0 || (actions.length === 1 && !cancel)) {
        // Information only: one OK-style button
        window.alert(text);
        actions[0]?.onPress?.();
        return;
    }

    // Confirm dialog: OK runs the (last) action button, Cancel runs cancel
    const action = actions[actions.length - 1];
    const label = action.text ? `\n\n[OK = ${action.text}]` : '';
    if (window.confirm(text + label)) action.onPress?.();
    else cancel?.onPress?.();
}

export const Alert = {
    alert: (title, message, buttons, options) =>
        Platform.OS === 'web'
            ? webAlert(title, message, buttons)
            : NativeAlert.alert(title, message, buttons, options),
};

export default Alert;
