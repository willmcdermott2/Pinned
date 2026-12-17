import { Screen } from '../../components/screen';
import { Body, Card, Title } from '../../components/ui';

export default function Photos() {
  return (
    <Screen>
      <Card style={{ gap: 8, alignItems: 'center', paddingVertical: 36 }}>
        <Title size={30}>Course photos</Title>
        <Body muted style={{ textAlign: 'center', maxWidth: 440 }}>Group shots and views from your rounds, shared with everyone, just your friends, or kept to yourself. Coming in the next update.</Body>
      </Card>
    </Screen>
  );
}
