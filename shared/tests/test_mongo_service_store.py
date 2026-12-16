from unittest.mock import MagicMock

from cryptography.fernet import Fernet

from shared.manager_core.store import _MongoBackend


def test_service_update_uses_workspace_for_read_and_write():
    store = _MongoBackend('', 'manager', Fernet(Fernet.generate_key()), client=MagicMock(), workspace_id='team')
    machines = store.db['machines']
    machines.find_one.return_value = store._prepare_doc('machines', {'service': 'mongod'}, 'vps')
    saved = store.update_fields('machines', 'vps', {'service': 'mongod-manager-arbiter'}, expected={'service': 'mongod'})
    selector = {'_ws': 'team', '_id': 'team:vps'}
    machines.find_one.assert_called_once_with(selector)
    assert machines.replace_one.call_args.args[0] == selector
    assert machines.replace_one.call_args.args[1]['_id'] == 'team:vps'
    assert saved['service'] == 'mongod-manager-arbiter'
